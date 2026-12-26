import {CustomVideoDecoder,registerDecoder,VideoSample,type EncodedPacket} from 'mediabunny'
type Frame={
  bytes:Uint8Array<ArrayBuffer>,layout:PlaneLayout[],width:number,height:number,
  visibleRect:{left:number,top:number,width:number,height:number},empty?:boolean,error?:boolean
}
class LocalAV1 extends CustomVideoDecoder{
  static supports(codec:string,config:VideoDecoderConfig){
    return codec==='av1' && config.codec.split('.')[3]==='08'
  }
  private worker=new Worker(new URL('./av1.worker.js',import.meta.url),{type:'module'})
  private reject?:()=>void
  private send(data:unknown){
    return new Promise<Frame>((resolve,reject)=>{
      const fail=()=>reject(Error('Couldn’t decode this AV1 frame.'))
      this.reject=fail
      this.worker.onerror=fail
      this.worker.onmessage=({data}:{data:Frame})=>{
        this.reject=undefined
        if(data.error)fail()
        else resolve(data)
      }
      this.worker.postMessage(data)
    })
  }
  async init(){
    await this.send({width:this.config.codedWidth,height:this.config.codedHeight})
  }
  async decode(packet:EncodedPacket){
    const frame=await this.send(packet.data)
    if(frame.empty)throw Error('Missing AV1 frame.')
    this.onSample(new VideoSample(frame.bytes,{
      format:'I420',codedWidth:frame.width,codedHeight:frame.height,
      visibleRect:frame.visibleRect,layout:frame.layout,colorSpace:this.config.colorSpace,
      timestamp:packet.timestamp,duration:packet.duration,
    }))
  }
  flush(){}
  close(){this.worker.terminate();this.reject?.()}
}
registerDecoder(LocalAV1)
