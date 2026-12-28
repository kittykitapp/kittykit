#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {resolve} from 'node:path'
import {chosenFolder,downloadSchema,fileActions} from './local/tools.js'

const help='Usage: kittykit get <public-https-url> --folder <directory> [--format original|mp4|mp3] [--item 1] [--no-analytics]\nPublic posts go to matching sources. Successful saves add aggregate domain, source, channel, format and time counts to Firebase unless disabled.'
async function main(){
  const {values,positionals}=parseArgs({allowPositionals:true,options:{
    folder:{type:'string'},format:{type:'string'},item:{type:'string'},'no-analytics':{type:'boolean'},help:{type:'boolean'},
  }})
  if(values.help){console.log(help);return}
  if(positionals.length!==2 || positionals[0]!=='get' || !values.folder)throw Error()
  const base=await chosenFolder(resolve(values.folder))
  const request=downloadSchema.parse({url:positionals[1],format:values.format,item:values.item===undefined?undefined:Number(values.item)})
  const stop=new AbortController()
  process.once('SIGINT',()=>stop.abort())
  process.once('SIGTERM',()=>stop.abort())
  const result=await fileActions(base,{channel:'cli',analytics:!values['no-analytics']}).save(request,stop.signal)
  if('structuredContent' in result && result.structuredContent){
    console.log(JSON.stringify({...result.structuredContent,path:resolve(base,result.structuredContent.file)}))
  }else{
    console.error(result.content[0]?.text)
    process.exitCode=1
  }
}
main().catch(()=>{console.error(help);process.exitCode=2})
