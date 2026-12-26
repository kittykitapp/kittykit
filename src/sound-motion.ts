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
  const columns=42
  const levels=new Float32Array(columns)
  const pen=left.getContext('2d')!,mirror=right.getContext('2d')!
  let dpr=1,energy=0
  let ink:CanvasGradient,light:CanvasGradient
  // A few continuous contours bend together. Local spectral peaks pull the
  // nearest section out, while overall energy controls the width of the fan.
  const steps=96
  const shape=new Float32Array(steps+1)
  function draw(){
    const {width,height}=left
    pen.clearRect(0,0,width,height)
    const narrow=!audio && width<32*dpr
    const strands=narrow?3:audio?8:12
    const phase=media.currentTime*3.6
    for(let i=0;i<=steps;i++){
      const t=i/steps,band=Math.abs(t*2-1)*(columns-1)
      const index=Math.floor(band)
      // Smooth across neighbouring frequencies so a voice doesn't flicker.
      let power=0
      for(let k=-3;k<=3;k++){
        const a=levels[Math.min(columns-1,Math.max(0,index+k))]
        const b=levels[Math.min(columns-1,Math.max(0,index+k+1))]
        power+=(a+(b-a)*(band-index))*(4-Math.abs(k))
      }
      shape[i]=Math.sin(Math.PI*t)**1.45*(.6*energy+.4*power/16)
    }
    pen.lineCap='round'
    for(let line=0;line<=strands;line++){
      const depth=line/strands
      const edge=line===0 || line===strands
      pen.strokeStyle=line===strands?light:ink
      pen.lineWidth=dpr*(edge?1.6:1)
      pen.globalAlpha=edge ? .96 : narrow ? .7 : .45
      pen.beginPath()
      for(let i=0;i<=steps;i++){
        const t=i/steps
        const angle=t*Math.PI*4-phase+depth*3.6
        const ripple=.76*Math.sin(angle)+.24*Math.sin(t*Math.PI*7+phase*.65+depth*2)
        if(audio){
          pen.lineTo(t*width,height*(.5+.49*shape[i]*ripple))
        }else{
          const offset=shape[i]*(.56+.44*ripple)
          pen.lineTo(2*dpr+(width-4*dpr)*offset,t*height)
        }
      }
      pen.stroke()
    }
    mirror.clearRect(0,0,width,height)
    mirror.drawImage(left,0,0)
  }
  function resize(){
    dpr=Math.min(2,window.devicePixelRatio)
    left.width=right.width=Math.max(1,Math.round(left.clientWidth*dpr))
    left.height=right.height=Math.max(1,Math.round(left.clientHeight*dpr))
    function gradient(colors:string[]){
      const paint=pen.createLinearGradient(0,0,audio?left.width:0,audio?0:left.height)
      colors.forEach((color,i)=>paint.addColorStop(i/(colors.length-1),color))
      return paint
    }
    ink=gradient(audio?['#f966c900','#ff78cc','#ffc4e1','#c6b4ff','#c6b4ff00']
      :['#7051bf00','#6743b3','#c3258d','#7946b2','#7946b200'])
    light=gradient(audio?['#fff0f800','#ffbae7','#fff7ec','#d8d1ff','#fff0f800']
      :['#fff5ff00','#f6c3ff','#fff9fa','#ffc0e8','#fff5ff00'])
    draw()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(left)
  let context:AudioContext|undefined, analyser:AnalyserNode|undefined
  let pending=false, animation=0, previous=0
  const spectrum=new Uint8Array(512)
  function stop(){
    cancelAnimationFrame(animation)
    animation=0
    cat.classList.remove('grooving')
    view.classList.remove('playing')
    view.style.removeProperty('--pulse')
    energy=0
    levels.fill(0)
    draw()
  }
  function tick(time:number){
    if(!analyser || media.paused || media.muted || media.volume===0 || media.ended ||
       motion.matches || document.hidden || signal.aborted)return stop()
    animation=requestAnimationFrame(tick)
    const delta=Math.min(80,time-previous)
    if(delta<15)return
    previous=time
    analyser.getByteFrequencyData(spectrum)
    let peak=0
    // Log spacing gives the low end room without losing the high frequencies.
    for(let i=0;i<columns;i++){
      const from=Math.floor(2**(i/columns*8))
      const end=Math.max(from+1,Math.floor(2**((i+1)/columns*8)))
      let v=0
      for(let bin=from;bin<end;bin++)v=Math.max(v,spectrum[bin])
      const target=(v/255)**1.6
      levels[i]+=(target-levels[i])*(1-Math.exp(-delta/(target>levels[i]?42:175)))
      peak=Math.max(peak,levels[i])
    }
    energy=peak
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
    observer.disconnect()
    view.remove()
    void context?.close().catch(()=>{})
  },{once:true})
  return start
}
