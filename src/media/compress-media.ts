import {fileType} from '../files/files'
import {encode,imageCopy} from '../files/prepare'

type Report=(label:string,percent?:number)=>void

// Never flatten an animation to its first frame. Skip metadata by length so
// a large colour profile before IDAT or VP8 doesn't disqualify a still.
async function still(file:File,type:string){
  if(['image/bmp','image/jpeg'].includes(type))return true
  const start=new Uint8Array(await file.slice(0,65536).arrayBuffer())
  const header=new DataView(start.buffer)
  if(['image/avif','image/heic','image/heif'].includes(type)){
    if(header.byteLength<16 || header.getUint32(4)!==0x66747970)return false
    const end=header.getUint32(0)
    if(end>start.length || end<16)return false
    const brands=new TextDecoder().decode(start.subarray(8,end))
    return /avif|heic|heix|mif1/.test(brands) && !/avis|msf1|hevc|hevx/.test(brands)
  }
  if(type==='image/gif'){
    // Walk GIF blocks rather than guessing from the extension or a pixel byte.
    if(file.size>16*1024*1024)return false
    const bytes=file.size===start.length?start:new Uint8Array(await file.arrayBuffer())
    const palette=(flags:number)=>flags&128 ? 6<<(flags&7) : 0
    let images=0
    for(let i=13+palette(bytes[10]);i<bytes.length;){
      const block=bytes[i++]
      if(block===0x3b)return images===1
      if(block===0x21)i++
      else if(block===0x2c){
        if(++images>1)return false
        i+=10+palette(bytes[i+8])
      }else return false
      while(i<bytes.length && bytes[i])i+=1+bytes[i]
      i++
    }
    return false
  }
  const png=type==='image/png' || type==='image/apng'
  if(!png && type!=='image/webp')return false
  let pos=png?8:12
  for(let n=0;n<256 && pos+8<=file.size;n++){
    const cached=pos+8<=start.length
    const data=cached?header:new DataView(await file.slice(pos,pos+8).arrayBuffer())
    const i=cached?pos:0
    const tag=data.getUint32(png?i+4:i)
    if(tag===0x6163544c || tag===0x414e494d)return false // acTL, ANIM
    if(tag===0x49444154 || tag===0x56503820 || tag===0x5650384c)return true // IDAT, VP8, VP8L
    const size=data.getUint32(png?i:i+4,!png)
    pos+=size+(png?12:8+size%2)
  }
  return false
}

export async function compressMedia(file:File,player:HTMLImageElement|HTMLMediaElement,
  signal:AbortSignal,report:Report){
  if(player instanceof HTMLImageElement){
    const type=fileType(file.name,file.type)
    if(!await still(file,type)){
      throw Error('Kitty kept the original so you won’t lose any frames. Choose Create ZIP for an archive.')
    }
    signal.throwIfAborted()
    const target=type==='image/jpeg'?'jpeg':'webp'
    const out=await imageCopy(player,file.name,target,signal,.78,true)
    return {...out,name:out.name.replace(/(\.[^.]+)$/,'-compressed$1')}
  }
  if(player instanceof HTMLAudioElement){
    // Aim below the source bitrate, including when the input is already MP3.
    const rate=player.duration>0?file.size*8/(1000*player.duration):192
    const kbps=[128,112,96,80,64,56,48,40].find(k=>k<=rate*.78) ?? 32
    return encode(file,'mp3',signal,report,undefined,undefined,kbps)
  }
  if(player instanceof HTMLVideoElement){
    let short=Math.min(player.videoWidth,player.videoHeight)
    if(!short && import.meta.env.MODE==='videos'){
      short=await (await import('../files/compress')).av1ShortEdge(file).catch(()=>undefined) || 0
    }
    signal.throwIfAborted()
    if(short<4)throw Error('Kitty can’t read the video dimensions yet. Try again when the preview loads.')
    const target=Math.min(720,Math.floor(short*7/20)*2)
    if(import.meta.env.MODE==='videos')return (await import('../files/compress')).compress(file,target,signal,report)
    return encode(file,'mp4',signal,report,target)
  }
  throw Error('This file can’t be compressed here. The original is ready.')
}
