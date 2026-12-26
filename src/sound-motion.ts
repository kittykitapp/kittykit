// Only the local player is analysed. A small sliding window of samples
// drives the display. No microphone, second decode or network request.
export function soundMotion(media:HTMLMediaElement,frame:HTMLElement,tool:HTMLElement,signal:AbortSignal){
  const audio=media instanceof HTMLAudioElement
  const cat=tool.querySelector<HTMLElement>('.perch')!
  const view=document.createElement('div')
  view.className='soundViz'
  view.setAttribute('aria-hidden','true')
  const logo=document.querySelector<HTMLImageElement>('header .mini')!
  if(audio){
    const record=document.createElement('span')
    record.className='record'
    const label=document.createElement('span')
    const face=logo.cloneNode() as HTMLImageElement
    face.alt=''
    label.append(face)
    record.append(label)
    view.append(record)
    frame.prepend(view)
  }else document.getElementById('screen')!.append(view)
  const left=document.createElement('canvas'),right=document.createElement('canvas')
  view.prepend(left)
  view.append(right)
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const columns=audio?26:42
  const levels=new Float32Array(columns)
  const pen=left.getContext('2d')!,mirror=right.getContext('2d')!
  let bars=columns
  function draw(){
    const {width,height}=left
    pen.clearRect(0,0,width,height)
    pen.beginPath()
    if(audio){
      levels.forEach((level,i)=>{
        const rise=Math.max(.6,level*(height/2-4))
        pen.moveTo(i*10+5,height/2-rise)
        pen.lineTo(i*10+5,height/2+rise)
      })
    }else{
      // Spread bass out from the centre, with the high end at the tips.
      const step=height/bars
      for(let i=0;i<bars;i++){
        const distance=Math.abs((i+.5)*2/bars-1)
        const level=levels[Math.min(columns-1,Math.floor(distance*columns))]
        const y=step*(i+.5),start=step*.32
        const length=(width-2*start)*Math.sqrt(1-distance)*(.04+level*.96)
        pen.moveTo(start,y)
        pen.lineTo(start+Math.max(.1,length),y)
      }
      pen.save()
      pen.strokeStyle='#35253f'
      pen.lineWidth=step*.74
      pen.stroke()
      pen.restore()
    }
    pen.stroke()
    mirror.clearRect(0,0,width,height)
    mirror.drawImage(left,0,0)
  }
  function resize(){
    // Use real pixel dimensions so narrow phone margins keep rounded ends.
    const dpr=Math.min(2,window.devicePixelRatio)
    left.width=right.width=audio?columns*10:Math.max(1,Math.round(left.clientWidth*dpr))
    left.height=right.height=audio?140:Math.max(1,Math.round(left.clientHeight*dpr))
    bars=audio?columns:Math.max(12,Math.min(columns,Math.round(left.clientHeight/7)))
    const fill=pen.createLinearGradient(0,0,audio?left.width:0,audio?0:left.height)
    fill.addColorStop(0,audio?'#daff3a':'#ff49b9')
    fill.addColorStop(audio ? .42 : .26,'#ffb4d8')
    if(!audio){
      fill.addColorStop(.5,'#daff3a')
      fill.addColorStop(.74,'#ffb4d8')
    }
    fill.addColorStop(1,'#ff49b9')
    pen.strokeStyle=fill
    pen.lineWidth=audio?6:left.height/bars*.48
    pen.lineCap='round'
    draw()
  }
  const observer=audio?null:new ResizeObserver(resize)
  if(audio)resize()
  else observer!.observe(left)
  let context:AudioContext|undefined, analyser:AnalyserNode|undefined
  let pending=false, animation=0, previous=0
  const spectrum=new Uint8Array(512)
  function stop(){
    cancelAnimationFrame(animation)
    animation=0
    cat.classList.remove('grooving')
    view.classList.remove('playing')
    view.style.removeProperty('--pulse')
    levels.fill(0)
    draw()
  }
  function tick(time:number){
    if(!analyser || media.paused || media.muted || media.volume===0 || media.ended ||
       motion.matches || document.hidden || signal.aborted)return stop()
    animation=requestAnimationFrame(tick)
    if(time-previous<33)return
    previous=time
    analyser.getByteFrequencyData(spectrum)
    let peak=0
    // Log spacing gives the low end room without losing the high frequencies.
    for(let i=0;i<columns;i++){
      const from=Math.floor(2**(i/columns*8))
      const end=Math.max(from+1,Math.floor(2**((i+1)/columns*8)))
      let v=0
      for(let bin=from;bin<end;bin++)v=Math.max(v,spectrum[bin])
      levels[i]=Math.max(levels[i]*.82,(v/255)**1.6)
      peak=Math.max(peak,levels[i])
    }
    draw()
    view.classList.toggle('playing',peak>.01)
    const pulse=peak*peak
    cat.style.setProperty('--stretch',(1+.045*pulse).toFixed(3))
    cat.style.setProperty('--sway',(Math.sin(media.currentTime*4)*pulse*1.4).toFixed(2)+'deg')
    view.style.setProperty('--pulse',String(1+pulse*.07))
  }
  // Activate during the play gesture. Leave native playback alone unless the
  // audio context is running and the source is a same-origin local blob.
  async function start(){
    if(pending || signal.aborted || motion.matches || document.hidden || !media.src.startsWith('blob:') ||
      media.muted || !media.volume || !window.AudioContext)return
    pending=true
    try{
      context??=new AudioContext()
      if(context.state!=='running')await context.resume()
      if(signal.aborted || context.state!=='running' || motion.matches)return
      if(!analyser){
        const meter=context.createAnalyser()
        meter.fftSize=1024
        meter.smoothingTimeConstant=.62
        const source=context.createMediaElementSource(media)
        source.connect(context.destination)
        source.connect(meter)
        analyser=meter
      }
      if(!animation && !media.paused){
        cat.classList.add('grooving')
        animation=requestAnimationFrame(tick)
      }
    }catch{stop()}finally{pending=false}
  }
  const sync=()=>media.paused || media.ended || media.muted || !media.volume || document.hidden || motion.matches?stop():void start()
  for(const name of ['playing','volumechange'])media.addEventListener(name,sync,{signal})
  for(const name of ['pause','waiting','ended','error','emptied'])media.addEventListener(name,stop,{signal})
  motion.addEventListener('change',sync,{signal})
  document.addEventListener('visibilitychange',sync,{signal})
  signal.addEventListener('abort',()=>{
    stop()
    cat.style.removeProperty('--stretch')
    cat.style.removeProperty('--sway')
    observer?.disconnect()
    view.remove()
    void context?.close().catch(()=>{})
  },{once:true})
  return start
}
