// The worker receives only short, local PCM blocks. The only remote asset is
// this pinned, multilingual Whisper Tiny model, cached separately from the app.
import {configureWasm,initWhisper,type WhisperContext} from '@fugood/node-whisper-wasm'
const model='https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny-q5_1.bin'
configureWasm({worker:false,threads:false,print:()=>{},printErr:()=>{}})
let context:WhisperContext|undefined

self.onmessage=async({data}:{data:Int16Array|null})=>{
  try{
    if(!data){
      context=await initWhisper({
        filePath:model,useGpu:false,modelCacheName:'kittykit-speech-v1',maxModelBytes:32152673,
      })
      self.postMessage({ready:true})
      return
    }
    if(!context)throw Error()
    const result=await context.transcribeData(data,{
      language:'auto',maxThreads:1,translate:false,temperature:0,temperatureInc:0,suppressNst:true,
    }).promise
    self.postMessage({segments:result.segments})
  }catch{
    self.postMessage({error:context?'This device couldn’t finish the transcript. Try a shorter clip.':'Couldn’t load the speech model. Check your connection and try again.'})
  }
}
