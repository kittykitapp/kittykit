// Optional adapter for an operator's own dedicated Cobalt page. The hosting
// operator supplies their normal resolver and the exact origin of their tunnels.
// This module is not bundled into KittyKit or the static clip demo.
import {connect} from './partner.mjs'

export function connectCobalt(parentOrigin,tunnelOrigin,request){
  return connect(parentOrigin,async (link,signal)=>{
    if(!/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(link))throw Error()
    const reply=await request({url:link,downloadMode:'auto',localProcessing:'disabled',
      youtubeVideoContainer:'mp4',youtubeVideoCodec:'h264',videoQuality:'720'})
    signal.throwIfAborted()
    if(reply?.status!=='tunnel')throw Error()
    const url=new URL(reply.url)
    if(url.protocol!=='https:'||url.origin!==tunnelOrigin||url.pathname!=='/tunnel'||
      url.username||url.password||url.hash)throw Error()
    const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'})
    const type=res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const size=Number(res.headers.get('content-length'))
    const cap=256*1024*1024
    if(res.status!==200||!res.body||type!=='video/mp4'||size>cap){
      await res.body?.cancel()
      throw Error()
    }
    let bytes=0
    const stream=res.body.pipeThrough(new TransformStream({transform(chunk,controller){
      bytes+=chunk.byteLength
      if(bytes>cap)throw Error()
      controller.enqueue(chunk)
    }}),{signal})
    const file=await new Response(stream,{headers:{'Content-Type':type}}).blob()
    if(size && size!==file.size)throw Error()
    return file
  })
}
