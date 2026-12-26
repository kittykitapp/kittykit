import {adFreeHTML} from './ad-free.mjs'
// One local HTML file, including the full browser converter. No web service
// or CORS exception is needed to load the app or open a file from disk.
import {build} from 'vite'
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'

const videos=process.argv.includes('--videos')
const providers=videos || process.argv.includes('--providers')
const mode=videos?'videos-standalone':providers?'providers-standalone':'standalone'
// A file:// worker can have a different opaque origin from its parent.
// Send the compressed bytes as a data URL and unpack inside the worker.
// This avoids a fetch of a blob URL created by the parent tab.
const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64')
const core=moduleURL(await readFile(new URL(import.meta.resolve('@ffmpeg/core'))))
const embeddedCore=moduleURL(`
  import createCore from "${core}"
  export default async function(options) {
    // FFmpeg's loader encodes wasmURL in the fragment of the module URL.
    const {wasmURL} = JSON.parse(atob(options.mainScriptUrlOrBlob.split('#').pop()))
    const gzip = await fetch(wasmURL)
    const bytes = gzip.body.pipeThrough(new DecompressionStream('gzip'))
    const wasmBinary = await new Response(bytes).arrayBuffer()
    return createCore({...options, wasmBinary})
  }
`)
const result=await build({
  configFile:false,mode,envDir:false,publicDir:false,
  define:{
    'import.meta.url':'document.baseURI',
    'import.meta.env.VITE_GA4_ID':'undefined',
    'import.meta.env.VITE_FIREBASE_MEASUREMENT_ID':'undefined',
  },
  plugins:[{
    name:'embedded-converter',enforce:'pre',
    resolveId(id){
      if(id==='@ffmpeg/core/wasm?url')return '\0kittykit-wasm'
      if(id==='@ffmpeg/core?url')return '\0kittykit-core'
    },
    load(id){
      if(id==='\0kittykit-wasm')return 'export default document.getElementById("wasm").textContent'
      if(id==='\0kittykit-core')return 'export default '+JSON.stringify(embeddedCore)
    },
  }],
  worker:{format:'es'},
  experimental:{
    renderBuiltUrl(file){
      if(file.startsWith('assets/worker-'))return {runtime:'window.kittyWorkerUrl'}
    },
  },
  build:{
    lib:{entry:'src/main.ts',formats:['iife'],name:'KittyKit'},
    target:'es2022',write:false,minify:true,reportCompressedSize:false,
  },
})
const files=[result].flat().flatMap(r=>r.output)
const app=files.find(f=>f.type==='chunk'&&f.isEntry)
const worker=files.find(f=>f.type==='asset'&&f.fileName.startsWith('assets/worker-'))
if(files.length!==2||!worker||!app?.code.includes('window.kittyWorkerUrl'))throw Error('Unexpected standalone output')
const wasm=gzipSync(await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm'))))
const inline=code=>String(code).replace(/<\/script/gi,'<\\/script')
const text=path=>readFile(path,'utf8')
let html=(await text('index.html'))
  .replace(/<link rel="(?:manifest|preload)"[^>]*>/g,'')
  .replaceAll('src="art/peek.png"','data-kitty')
for(const file of ['tokens.css','kit.css','app.css']){
  const css=await text('public/'+file)
  html=html.replace('<link rel="stylesheet" href="/'+file+'">',()=>'<style>'+css+'</style>')
}
for(const file of new Set(html.match(/art\/[\w-]+\.(?:svg|png|gif)/g))){
  const mime=file.endsWith('.svg')?'image/svg+xml':'image/'+file.split('.').pop()
  html=html.replaceAll(file,'data:'+mime+';base64,'+await readFile('public/'+file,'base64'))
}
const licenses=[]
for(const file of (await readdir('public/licenses')).sort()){
  if(file.endsWith('.txt'))licenses.push(file+'\n'+await text('public/licenses/'+file))
}
const kitty=await readFile('public/art/peek.png','base64')
// Chromium rejects module workers opened via blob:null from file://.
const workerURL=moduleURL(worker.source)
const scripts=[
  '<script type="text/plain" id="notices">'+inline(licenses.join('\n\n'))+'</script>',
  '<script type="text/plain" id="wasm">data:application/gzip;base64,'+wasm.toString('base64')+'</script>',
  '<script>window.kittyWorkerUrl='+JSON.stringify(workerURL)+';',
  'for(const img of document.querySelectorAll("[data-kitty]"))img.src="data:image/png;base64,'+kitty+'";</script>',
  '<script>'+inline(app.code)+'</script>',
].join('\n')
html=html.replace('<script type="module" src="/src/main.ts"></script>',()=>scripts)
await mkdir('output',{recursive:true})
const destination=process.argv.includes('--default')?'output/KittyKit.html':videos?'output/KittyKit-Video.html':providers?'output/KittyKit-Providers.html':'output/KittyKit.html'
await writeFile(destination,providers ? adFreeHTML(html,videos) : html)
console.log('Standalone KittyKit · '+destination+' · '+(Buffer.byteLength(html)/1048576).toFixed(1)+' MiB')
