import {ALL_FORMATS,AudioBufferSink,BlobSource,Input} from 'mediabunny'

// A small still for the sides of the player, not a timeline. Decode a few
// seconds of audio at most, even for a multi-gigabyte video. Keep only peaks.
export async function waveSample(file:File,duration:number,columns:number,signal:AbortSignal){
  signal.throwIfAborted()
  if(!(duration>0) || !Number.isFinite(duration))return
  const input=new Input({source:new BlobSource(file,{maxCacheSize:2*1024*1024}),formats:ALL_FORMATS})
  const release=()=>input.dispose()
  signal.addEventListener('abort',release,{once:true})
  try{
    const track=await input.getPrimaryAudioTrack()
    if(!track || !await track.canDecode())return
    const sink=new AudioBufferSink(track)
    const first=await track.getFirstTimestamp()
    const span=Math.min(duration,2)
    // A clip can start with silence. Try one more window in the middle.
    for(const start of duration>4?[first,first+duration/2]:[first]){
      const peaks=new Float32Array(columns)
      for await(const {buffer,timestamp} of sink.buffers(start,start+span)){
        signal.throwIfAborted()
        for(let ch=0;ch<Math.min(buffer.numberOfChannels,2);ch++){
          const data=buffer.getChannelData(ch)
          for(let i=0;i<data.length;i++){
            const bin=Math.floor((timestamp-start+i/buffer.sampleRate)*columns/span)
            if(bin>=0 && bin<columns)peaks[bin]=Math.max(peaks[bin],Math.abs(data[i]))
          }
        }
      }
      const max=Math.max(...peaks)
      if(max>.0001)return peaks.map(v=>v/max)
    }
  }finally{
    signal.removeEventListener('abort',release)
    if(!signal.aborted)release()
  }
}
