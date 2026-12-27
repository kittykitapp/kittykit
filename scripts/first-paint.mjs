import sharp from 'sharp'
import {readFile,writeFile,unlink} from 'node:fs/promises'

// Keep the originals for the design kit and offline single-file build. The PWA
// uses one shared image across the face, paws, tail and the smaller page cats.
export async function firstPaint(root,html){
  const art=root+'art/'
  const face=sharp(art+'peek.png')
  const [tiny]=await Promise.all([
    face.clone().resize(160).webp({quality:55}).toBuffer(),
    face.clone().resize(944).webp({quality:74,effort:5}).toFile(art+'peek.webp'),
    sharp(art+'pounce.png').webp({quality:80}).toFile(art+'pounce.webp'),
  ])
  for(const name of ['peek','pounce'])await unlink(art+name+'.png')

  // Make the very first response paintable before styles, scripts or full
  // artwork arrive. Each layer uses the same clip path at both resolutions.
  const preload='<link rel="preload" href="art/peek.webp" as="image" fetchpriority="high">'
  // Never flash the legacy toolbar while the video app is loading.
  const preview='<style>body:not(.videoMode) :is(.social,footer){visibility:hidden}</style><style id="kitten">.perch img:not(.bow),.panelKitty .fur{aspect-ratio:2;background:url(data:image/webp;base64,'+
    tiny.toString('base64')+') center/100% 100% no-repeat}</style>'
  html=html.replace('<title>',preload+'<title>')
    .replaceAll('art/peek.png','art/peek.webp')
    .replace('<img class="fur"',`<img class="fur" fetchpriority="high" onload="document.getElementById('kitten')?.remove()"`)
    .replace('<img src="art/icon-192.png"', '<img loading="lazy" src="art/icon-192.png"')
  // The mark and wordmark stay visible even on the first slow frame.
  for(const name of ['mark.svg','wordmark.svg']){
    const image=await readFile(art+name,'base64')
    html=html.replace('src="art/'+name+'"','src="data:image/svg+xml;base64,'+image+'"')
  }
  for(const name of ['tokens.css','kit.css','app.css']){
    const css=(await readFile(root+name,'utf8')).replaceAll('art/pounce.png','art/pounce.webp')
    const tag='<link rel="stylesheet" href="./'+name+'">'
    if(!html.includes(tag))throw Error('Missing stylesheet: '+name)
    html=html.replace(tag,()=>'<style>'+css+'</style>')
    await unlink(root+name)
  }
  // Standalone launches paint a lightweight still while the local GIF decodes.
  const still=await sharp(art+'kitty-launch.gif').resize(240).webp().toBuffer()
  const launch=(await readFile('src/launch.html','utf8'))
    .replace('__STILL__','data:image/webp;base64,'+still.toString('base64'))
    .replace('__SIGNATURE__','data:image/svg+xml;base64,'+await readFile(art+'wordmark.svg','base64'))
  return html.replace('</head>',preview+'</head>').replace('<body>',()=>'<body>'+launch)
}
