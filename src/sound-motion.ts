// The live display reads playback samples. No microphone access or uploads.
export function soundMotion(media:HTMLMediaElement,frame:HTMLElement,tool:HTMLElement,signal:AbortSignal,localFile?:File){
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
  let still:Float32Array|undefined
  const levels=new Float32Array(columns)
  const pen=left.getContext('2d')!,mirror=right.getContext('2d')!
  let dpr=1,energy=0
  // A pair of striped sound waves. Video grows out into the sky. The
  // audio version runs horizontally, with the record between its two halves.
  const glint=new Path2D('M0 -1 Q.11 -.12 .83 0 Q.11 .12 0 1 Q-.11 .12 -.83 0 Q-.11 -.12 0 -1Z')
  const bands=new Float32Array(3)
  let paint:CanvasGradient,rows=0
  const mixes:Float32Array[]=[]
  const samples=new Float32Array(1024)
  const trail=new Float32Array(29)
  let lastSample=0
  function resize(){
    dpr=Math.min(2,window.devicePixelRatio || 1)
    left.width=right.width=Math.max(1,Math.round(left.clientWidth*dpr))
    left.height=right.height=Math.max(1,Math.round(left.clientHeight*dpr))
    const width=left.width/dpr,height=left.height/dpr
    const length=audio?width:height
    rows=Math.max(9,Math.round(length/(audio?6.5:width<25?5:width<55?7.5:8.5)))
    // Precompute the three broad swells and taper the ends into dots.
    mixes.length=0
    for(let i=0;i<rows;i++){
      const t=(i+.5)/rows
      const swell=(center:number,spread:number)=>Math.exp(-(((t-center)/spread)**2))
      mixes.push(Float32Array.of(swell(.51,.106),swell(.27,.074),swell(.75,.064),Math.sin(Math.PI*t)**.65))
    }
    paint=audio?pen.createLinearGradient(0,0,0,height):pen.createLinearGradient(0,0,width,0)
    const colors=audio?['#feff9e','#ffbad7','#ff5fc0','#ffbad7','#feffa3']
      :['#512248','#82205a','#d9127e','#ff479b','#ff83ad']
    colors.forEach((color,i)=>paint.addColorStop(i/(colors.length-1),color))
    draw()
  }
  function shine(x:number,y:number,size:number){
    if(size<1)return
    pen.save()
    pen.translate(x,y)
    pen.scale(size,size)
    pen.lineWidth=1.25/size
    pen.lineJoin='round'
    pen.strokeStyle=audio?'#ff76b0':'#762051'
    pen.fillStyle='#feffbe'
    pen.stroke(glint)
    pen.fill(glint)
    pen.restore()
  }
  function draw(){
    const {width,height}=left
    pen.clearRect(0,0,width,height)
    mirror.clearRect(0,0,width,height)
    const preview=energy<=.01?still:undefined
    if(!rows || (!audio && energy<=.01))return
    // Retain transients in each range, including quiet spoken words.
    bands.fill(0)
    for(let i=0;i<columns;i++){
      const band=i<13?0:i<29?1:2
      bands[band]=Math.max(bands[band],levels[i])
    }
    const w=width/dpr,h=height/dpr
    const compact=!audio && w<24
    const pitch=(audio?w:h)/rows
    const weight=Math.min(pitch*.62,compact?Math.min(w*.23,2.6):5)
    const length=w-weight-1
    pen.save()
    pen.scale(dpr,dpr)
    pen.lineWidth=weight
    pen.lineCap='round'
    pen.strokeStyle=paint
    for(let i=0;i<rows;i++){
      const [low,mid,high,fade]=mixes[i]
      const pos=(i+.5)*pitch
      const detail=levels[Math.floor(i/rows*columns)]
      const swell=low*bands[0]+mid*bands[1]*.85+high*bands[2]*.76
      // The newest transient starts in the middle and travels to both ends.
      const echo=trail[Math.round(Math.abs(1-2*i/(rows-1))*(trail.length-1))]
      const level=preview ? fade*.82*preview[Math.floor(i/rows*columns)]
        :fade*Math.min(1,(.16*detail+.18*energy+1.23*swell)*(.65+.71*echo))
      pen.globalAlpha=(.36+.64*fade)*(audio ? .72+.28*energy : 1)
      pen.beginPath()
      if(audio){
        const radius=(h-weight)*.48*level
        pen.moveTo(pos,h/2-radius)
        pen.lineTo(pos,h/2+radius+.01)
      }else{
        const spine=weight/2+.5+length*.32
        pen.moveTo(spine-length*.32*level,pos)
        pen.lineTo(spine+length*.68*level+.01,pos)
      }
      pen.stroke()
    }
    pen.globalAlpha=1
    if(!compact && energy>.06){
      const size=Math.min(11,w*.185,h*.09)*(.72+.48*trail[0])
      if(audio){
        shine(w*.33,h*.19,size*Math.sqrt(bands[1]))
        shine(w*.74,h*.82,size*.8*bands[0])
      }else{
        shine(w*.66,h*.16,size*Math.sqrt(bands[1]))
        shine(w*.8,h*.7,size*Math.sqrt(bands[0]))
        shine(w*.69,h*.88,size*.8*Math.sqrt(bands[2]))
      }
    }
    pen.restore()
    mirror.drawImage(left,0,0)
  }
  const observer=new ResizeObserver(resize)
  observer.observe(left)
  // Only audio files need a still. Video uses the live playback analyser.
  if(import.meta.env.MODE==='videos' && audio && localFile){
    media.addEventListener('loadedmetadata',async()=>{
      const job=AbortSignal.any([signal,AbortSignal.timeout(5000)])
      try{
        const {waveSample}=await import('./wave-sample')
        const peaks=await waveSample(localFile,media.duration,columns,job)
        if(job.aborted || !peaks)return
        still=peaks
        view.classList.add('sampled')
        draw()
      }catch{ /* Unsupported codecs can still drive the live meter during playback. */ }
    },{once:true,signal})
  }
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
    trail.fill(0)
    lastSample=0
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
    analyser.getFloatTimeDomainData(samples)
    let sum=0
    for(let i=0;i<samples.length;i++)sum+=samples[i]*samples[i]
    const rms=Math.sqrt(sum/samples.length)
    // A fixed sampling interval keeps the trail speed independent of refresh rate.
    if(!lastSample || time-lastSample>=16){
      const advance=lastSample?Math.min(trail.length,Math.floor((time-lastSample)/16)):trail.length
      trail.copyWithin(advance,0)
      trail.fill(Math.min(1,Math.sqrt(rms*22)),0,advance)
      lastSample=advance===trail.length?time:lastSample+advance*16
    }
    let peak=0
    // Log spacing gives the low end room without losing the high frequencies.
    for(let i=0;i<columns;i++){
      const from=Math.floor(2**(i/columns*8))
      const end=Math.max(from+1,Math.floor(2**((i+1)/columns*8)))
      let v=0
      for(let bin=from;bin<end;bin++)v=Math.max(v,spectrum[bin])
      const target=(v/255)**1.25
      levels[i]+=(target-levels[i])*(1-Math.exp(-delta/(target>levels[i]?32:145)))
      peak=Math.max(peak,levels[i])
    }
    energy=peak
    draw()
    view.classList.toggle('playing',peak>.01)
    const pulse=peak*peak*(.45+.55*trail[0])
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
        meter.fftSize=samples.length
        meter.maxDecibels=-16
        meter.smoothingTimeConstant=.48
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
