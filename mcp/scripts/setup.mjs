// One local build for the app, CLI and stdio. Only explicit setup writes
// client settings. No postinstall hooks or remote startup scripts.
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'
import {join,resolve} from 'node:path'
import {access,copyFile,lstat,mkdir,readFile,realpath,writeFile} from 'node:fs/promises'
import {parseArgs} from 'node:util'

const root=fileURLToPath(new URL('../../',import.meta.url))
const run=(command,args)=>execFileSync(command,args,{cwd:root,stdio:'inherit'})
const npm=args=>process.env.npm_execpath?run(process.execPath,[process.env.npm_execpath,...args]):run('npm',args)
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
const usage='npm run setup:local -- codex|claude|cursor|vscode|skill|stdio [--folder PATH] [--no-analytics]'
async function refreshSkill(target){
  const source=join(root,'.agents/skills/kittykit')
  await mkdir(join(target,'agents'),{recursive:true})
  for(const name of ['SKILL.md','agents/openai.yaml']){
    await copyFile(join(source,name),join(target,name))
  }
}
async function setup(){
  const {values,positionals}=parseArgs({allowPositionals:true,options:{
    folder:{type:'string'},'no-analytics':{type:'boolean'},'use-build':{type:'boolean'},
  }})
  const [client]=positionals
  if(positionals.length!==1 || !['codex','claude','cursor','vscode','skill','stdio','update'].includes(client))throw Error(usage)
  if(client==='update'){
    if(git('branch','--show-current')!=='main' || git('status','--porcelain') ||
       !/^(https:\/\/github.com\/|git@github.com:)kittykitapp\/kittykit(\.git)?$/.test(git('remote','get-url','origin'))){
      throw Error('Update needs a clean main checkout of kittykitapp/kittykit. Otherwise update your branch yourself and run npm run build.')
    }
    run('git',['pull','--ff-only','origin','main'])
  }
  if(!values['use-build'] || client==='update'){
    npm(['ci'])
    run(process.execPath,[join(root,'node_modules/playwright/cli.js'),'install','chromium'])
    npm(['run','build'])
  }
  if(client==='update'){
    for(const dir of ['.agents','.claude']){
      const target=join(homedir(),dir,'skills','kittykit')
      if(await readFile(join(target,'.kittykit-install'),'utf8').catch(()=>null)===root &&
         !(await lstat(target)).isSymbolicLink())await refreshSkill(target)
    }
    console.log('Updated the app, local sources and tools. Restart your assistant to reload them.')
    return
  }
  await access(join(root,'dist/index.html'))
  const stdio=join(root,'mcp/dist/stdio.js')
  await access(stdio)
  const folder=resolve(values.folder || join(homedir(),'KittyKit-files'))
  await mkdir(folder,{recursive:true,mode:0o700})
  const base=await realpath(folder)
  if(base===await realpath(homedir()) || base===resolve(base,'..') || (await lstat(folder)).isSymbolicLink()){
    throw Error('Choose a dedicated local files folder.')
  }
  const extra=values['no-analytics']?['--no-analytics']:[]
  const args=[stdio,'--folder',base,...extra]
  console.log('Local files folder:',base)
  console.log('Public posts may go to several providers.'+(extra.length?' Counts are off.':' Firebase receives domain, source, channel, format and time counters after a successful save. Use --no-analytics to opt out.'))
  if(['codex','claude','skill'].includes(client)){
    const target=join(homedir(),client==='claude'?'.claude':'.agents','skills','kittykit')
    const marker=join(target,'.kittykit-install')
    await mkdir(resolve(target,'..'),{recursive:true})
    try{await mkdir(target,{mode:0o700})}catch(error){
      if(error.code!=='EEXIST' || (await lstat(target)).isSymbolicLink() ||
         await readFile(marker,'utf8').catch(()=>null)!==root)throw Error('Existing skill left untouched: '+target)
    }
    await writeFile(marker,root)
    await refreshSkill(target)
    const cli=join(root,'mcp/dist/cli.js')
    const helper=`import {spawnSync} from 'node:child_process'
if(process.argv.slice(2).some(arg=>arg==='--folder'||arg.startsWith('--folder=')))throw Error('The output folder is fixed at setup.')
const result=spawnSync(process.execPath,[${JSON.stringify(cli)},'get','--folder',${JSON.stringify(base)},...${JSON.stringify(extra)},...process.argv.slice(2)],{stdio:'inherit'})
process.exitCode=result.status??1
`
    await writeFile(join(target,'get.mjs'),helper)
    console.log('Installed KittyKit skill:',target)
  }
  if(client==='codex')run('codex',['mcp','add','kittykit-local','--',process.execPath,...args])
  else if(client==='claude')run('claude',['mcp','add','--scope','user','--transport','stdio','kittykit-local','--',process.execPath,...args])
  else if(client!=='skill'){
    const entry={command:process.execPath,args}
    const config=client==='vscode'?{servers:{'kittykit-local':{type:'stdio',...entry}}}:{mcpServers:{'kittykit-local':entry}}
    console.log('Merge this entry into your client configuration. Keep your existing servers.')
    console.log(JSON.stringify(config,null,2))
  }
  console.log('Restart your assistant and try “Save this Reel as an MP4” with a public link.')
}
setup().catch(e=>{console.error(e.message);process.exitCode=1})
