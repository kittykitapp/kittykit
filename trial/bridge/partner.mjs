// Install only on a participating provider's origin. No access to the
// parent DOM, no API keys or media URLs sent to the parent.
export function connect(parentOrigin,resolve){
  const client=new URL(parentOrigin)
  if(client.origin!==parentOrigin||parentOrigin===location.origin||
    (client.protocol!=='https:'&&client.hostname!=='127.0.0.1'))throw Error('Invalid parent origin')
  if(window.parent===window)return ()=>{}
  const channel='kittykit/1'
  const job=new AbortController()
  let id
  const send=(type,extra={})=>{
    if(!job.signal.aborted)window.parent.postMessage({channel,id,type,...extra},parentOrigin)
  }
  const close=()=>job.abort()
  window.addEventListener('pagehide',close,{once:true,signal:job.signal})
  window.addEventListener('message',receive,{signal:job.signal})
  async function receive(event){
    if(event.origin!==parentOrigin||event.source!==window.parent)return
    const data=event.data
    if(!data||data.channel!==channel||typeof data.id!=='string'||!/^[-0-9a-f]{36}$/.test(data.id))return
    if(!id && data.type==='hello'){
      id=data.id
      return send('ready')
    }
    if(!id||data.type!=='open'||data.id!==id)return
    window.removeEventListener('message',receive)
    try{
      if(typeof data.link!=='string'||data.link.length>2048)throw Error()
      const file=await resolve(data.link,job.signal)
      if(!(file instanceof Blob)||file.type!=='video/mp4'||file.size<512||file.size>256*1024*1024)throw Error()
      send('file',{file})
    }catch{send('error')}
    finally{close()}
  }
  return close
}
