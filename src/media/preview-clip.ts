import {CustomSource,Input,MP4,EncodedPacketSink,BufferTarget,Output,EncodedVideoPacketSource,Mp4OutputFormat} from 'mediabunny'

// Copy only complete video packets. Preserve the original offsets even if
// the index came from a range. A read in the missing middle ends the clip.
export async function makePreview(head:Uint8Array,end:number,tail:Uint8Array|undefined,signal:AbortSignal){
  const source=new CustomSource({
    getSize:()=>end+(tail?.length || 0),
    read(start,finish){
      signal.throwIfAborted()
      if(finish<=head.length)return head.subarray(start,finish)
      if(tail && start>=end)return tail.subarray(start-end,finish-end)
      throw Error('Outside preview')
    },
  })
  const input=new Input({source,formats:[MP4]})
  try{
    const track=await input.getPrimaryVideoTrack()
    const codec=await track?.getCodec()
    const decoderConfig=await track?.getDecoderConfig()
    if(!track || !codec || !decoderConfig)return
    const sink=new EncodedPacketSink(track)
    const video=new EncodedVideoPacketSource(codec)
    const target=new BufferTarget()
    const output=new Output({format:new Mp4OutputFormat(),target})
    output.addVideoTrack(video,{rotation:await track.getRotation()})
    let packet=await sink.getFirstKeyPacket()
    if(!packet || Math.abs(packet.timestamp)>.5)return
    await output.start()
    let count=0,bytes=0,duration=0
    while(packet && count<160 && packet.timestamp<4){
      signal.throwIfAborted()
      bytes+=packet.byteLength
      if(bytes>head.length)break
      await video.add(packet,count===0?{decoderConfig}:undefined)
      duration=packet.timestamp+packet.duration
      count++
      packet=await sink.getNextPacket(packet).catch(()=>null)
    }
    if(duration<.75 || duration>5 || signal.aborted){
      await output.cancel()
      return
    }
    await output.finalize()
    if(target.buffer)return new Blob([target.buffer],{type:'video/mp4'})
  }finally{input.dispose()}
}
