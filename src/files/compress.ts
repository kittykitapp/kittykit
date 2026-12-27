import {Input, BlobSource, ALL_FORMATS, Output, Mp4OutputFormat, StreamTarget, type StreamTargetChunk, Conversion, canEncodeAudio} from 'mediabunny'
import type {Output as Exported} from '../media/media'
import {workingFile,discard,storageMessage} from './scratch'
import {encode} from './prepare'

type Report=(label:string,percent?:number)=>void
// The bundled FFmpeg build can't decode AV1. WebCodecs can also use hardware
// codecs and avoid copying a whole long movie through the WebAssembly heap.
async function native(file:File,short:number,signal:AbortSignal,report:Report,retry:boolean):Promise<Exported|undefined>{
  if(!globalThis.VideoDecoder || !globalThis.VideoEncoder)return
  const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS})
  let disk:Awaited<ReturnType<typeof workingFile>>
  let sink:FileSystemWritableFileStream|undefined
  let completed=false
  try{
    const picture=await input.getPrimaryVideoTrack()
    if(!picture)return
    const duration=await input.computeDuration()
    const codec=await picture.getCodec()
    if(!Number.isFinite(duration) || duration<=0 || (duration<10 && codec==='avc' && !retry))return
    if(!await picture.canDecode()){
      if(codec!=='av1')return
      await import('../media/av1')
      if(!await picture.canDecode())return
    }
    const audio=await input.getPrimaryAudioTrack()
    const width=await picture.getDisplayWidth(),height=await picture.getDisplayHeight()
    const rate=file.size*8/duration
    const audioRate=rate<450000?64000:96000
    const channels=audio?Math.min(2,await audio.getNumberOfChannels()):2
    const shrinkAudio=audio && await audio.canDecode() && await canEncodeAudio('aac',{
      numberOfChannels:channels,sampleRate:44100,bitrate:audioRate,
    })
    // Budget for the soundtrack and container as well as image quality.
    const audioBudget=!audio?0:shrinkAudio?audioRate:160000
    const bitrate=Math.floor(Math.max(64000,Math.min(rate*(retry ? .48 : .72)-audioBudget,short*short*4)))
    signal.throwIfAborted()
    disk=await workingFile(signal)
    if(disk && typeof disk.handle.createWritable==='function'){
      sink=await disk.handle.createWritable()
    }
    // Private windows and older Safari may lack OPFS writers. Keep the chunks
    // as immutable slices, including MP4 header rewrites, without a giant buffer.
    let parts=new Blob([],{type:'video/mp4'})
    const stream=sink??new WritableStream<StreamTargetChunk>({
      write({data,position}){
        signal.throwIfAborted()
        if(position>parts.size)throw Error('Missing output bytes')
        const before=position===parts.size?parts:parts.slice(0,position)
        parts=new Blob([before,data,parts.slice(position+data.byteLength)],{type:'video/mp4'})
      },
    })
    const target=new StreamTarget(stream,{chunked:true,chunkSize:1024*1024})
    const output=new Output({format:new Mp4OutputFormat({fastStart:false}),target})
    const conversion=await Conversion.init({
      input,output,tracks:'primary',showWarnings:false,tags:{},
      video:{codec:'avc',forceTranscode:true,bitrate,...(width>=height?{height:short}:{width:short})},
      audio:shrinkAudio?{codec:'aac',forceTranscode:true,bitrate:audioRate,numberOfChannels:channels,sampleRate:44100}:{codec:'aac'},
    })
    if(!conversion.isValid || !conversion.utilizedTracks.includes(picture) ||
      (audio && !conversion.utilizedTracks.includes(audio)))return
    const cancel=()=>void conversion.cancel().catch(()=>{})
    let last=-1
    conversion.onProgress=p=>{
      const percent=Math.min(99,Math.floor(p*100))
      if(percent>last){last=percent;report('Compressing',percent)}
    }
    signal.throwIfAborted()
    signal.addEventListener('abort',cancel,{once:true})
    try{await conversion.execute()}finally{signal.removeEventListener('abort',cancel)}
    signal.throwIfAborted()
    const blob=sink?await disk!.result('video/mp4'):parts
    if(!blob.size)throw Error('Empty output')
    // Reject a partial export or a silently dropped soundtrack before enabling Save.
    const check=new Input({source:new BlobSource(blob),formats:ALL_FORMATS})
    try{
      const outputVideo=await check.getPrimaryVideoTrack()
      const outputAudio=await check.getPrimaryAudioTrack()
      if(!outputVideo || (audio && !outputAudio) ||
         (await outputVideo.computeDuration())+.5 < await picture.computeDuration() ||
         (audio && outputAudio && (await outputAudio.computeDuration())+.5 < await audio.computeDuration())){
        throw Error('Incomplete conversion')
      }
    }finally{check.dispose()}
    completed=!!sink
    return {blob,name:file.name.replace(/\.[^.]+$/,'')+'-'+short+'p.mp4',resolution:short,format:'mp4',hasAudio:!!audio}
  }finally{
    input.dispose()
    if(!completed){
      await sink?.abort().catch(()=>{})
      disk?.remove()
    }
  }
}

export async function compress(file:File,resolution:number,signal:AbortSignal,report:Report){
  for(const retry of [false,true]){
    signal.throwIfAborted()
    const short=retry?Math.max(2,Math.floor(resolution*.35)*2):resolution
    const update:Report=(label,p)=>report(retry?'Compressing again':label,p)
    update('Compressing')
    let result=await native(file,short,signal,update,retry).catch(error=>{
      signal.throwIfAborted()
      if(error?.name==='QuotaExceededError' || error?.message===storageMessage)throw Error(storageMessage)
      return undefined
    })
    if(!result){
      result=await encode(file,'mp4',signal,update,short)
    }
    signal.throwIfAborted()
    if(result.blob.size<file.size || retry)return result
    discard(result.blob)
  }
  throw Error('Couldn’t make a smaller copy. The original is ready to save.')
}

// Browsers that can't play AV1 may still encode H.264 after local software decoding.
export async function av1ShortEdge(file:File){
  const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS})
  try{
    const track=await input.getPrimaryVideoTrack()
    if(!track || await track.getCodec()!=='av1' || !globalThis.VideoEncoder)return
    return Math.min(await track.getDisplayWidth(),await track.getDisplayHeight())
  }finally{input.dispose()}
}
