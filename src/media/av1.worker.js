// Single-thread dav1d for browsers without a native AV1 decoder. The worker
// processes one packet at a time and never owns the entire movie.
import create from 'ogv/dist/ogv-decoder-video-av1-simd-wasm.js'
import wasm from 'ogv/dist/ogv-decoder-video-av1-simd-wasm.wasm?url'

let decoder
self.onmessage=async({data})=>{
  try{
    if(data.width){
      decoder=await create({
        locateFile:()=>wasm,
        videoFormat:{cropWidth:data.width,cropHeight:data.height,displayWidth:data.width,displayHeight:data.height},
        print:()=>{},printErr:()=>{},
      })
      decoder.init(()=>self.postMessage({ready:true}))
      return
    }
    decoder.frameBuffer=null
    decoder.processFrame(data,()=>{
      const frame=decoder.frameBuffer
      if(!frame)return self.postMessage({empty:true})
      const {width,height,chromaWidth,chromaHeight,cropLeft,cropTop,cropWidth,cropHeight}=frame.format
      if(chromaWidth!==Math.ceil(width/2) || chromaHeight!==Math.ceil(height/2))throw Error()
      const size=frame.y.bytes.length+frame.u.bytes.length+frame.v.bytes.length
      const bytes=new Uint8Array(size)
      let offset=0
      const layout=[frame.y,frame.u,frame.v].map(plane=>{
        const row={offset,stride:plane.stride}
        bytes.set(plane.bytes,offset)
        offset+=plane.bytes.length
        return row
      })
      decoder.recycleFrame(frame)
      self.postMessage({bytes,layout,width,height,visibleRect:{left:cropLeft,top:cropTop,width:cropWidth,height:cropHeight}},[bytes.buffer])
    })
  }catch{self.postMessage({error:true})}
}
