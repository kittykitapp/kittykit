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
  // Bass, voice and treble each tug one whisker. Keep the base anchored.
  const pad=new Path2D('M9 19Q16 8 23 19Q31 30 20 28Q16 26 12 28Q1 30 9 19Z')
  for(const [x,y,r] of [[5,13,-.4],[12,7,-.16],[21,7,.2],[28,13,.4]]){
    pad.moveTo(x+3*Math.cos(r),y+3*Math.sin(r))
    pad.ellipse(x,y,3,4.25,r,0,Math.PI*2)
  }
  function whiskers(){
    if(!energy)return
    const w=left.width/dpr,h=left.height/dpr
    const narrow=w<30
    const spread=Math.min(h*.25,Math.max(30,w*.52))
    const beat=energy**2
    pen.save()
    pen.scale(dpr,dpr)
    pen.translate(0,h*.54)
    pen.lineJoin='round'
    pen.lineCap='round'
    for(let i=0;i<3;i++){
      const band=[5,22,32][i]
      let strength=0
      for(let k=band-4;k<=band+4;k++)strength+=levels[k]/9
      const phase=media.currentTime*4+i*1.4
      const swing=Math.sin(phase)*(.04+.11*strength)
      const root=(i-1)*spread*.25
      const tip=spread*((i-1)*(.7+.36*strength+.14*beat)+swing)
      const reach=w*(.59+strength*.22+energy*.14)*(i===1?1:.93)
      const arch=spread*(-.29+.12*Math.sin(phase+.9)*energy)
      const thickness=Math.min(3.8,w*.082)*(1+strength*.25)
      const hair=new Path2D()
      hair.moveTo(1,root-thickness)
      hair.quadraticCurveTo(reach*.52,(tip+root)/2+arch-thickness,reach,tip)
      hair.quadraticCurveTo(reach*.52,(tip+root)/2+arch+thickness,1,root+thickness)
      hair.closePath()
      pen.lineWidth=narrow?1:2.4
      pen.strokeStyle='#fffdf8'
      pen.stroke(hair)
      pen.fillStyle=i===1?'#cf277e':'#37293d'
      pen.fill(hair)
    }
    if(!narrow){
      const size=Math.min(24,w*.33,spread*.56)*(.82+.26*beat)
      pen.translate(w*.48,-spread*(1.32+.34*beat))
      pen.rotate(.36+Math.sin(media.currentTime*3)*.15)
      pen.scale(size/32,size/32)
      pen.translate(-16,-16)
      pen.lineWidth=5
      pen.strokeStyle='#fffdf8'
      pen.stroke(pad)
      pen.lineWidth=1.8
      pen.strokeStyle='#39253b'
      pen.stroke(pad)
      pen.fillStyle='#ff71b8'
      pen.fill(pad)
    }
    pen.restore()
  }
  // A few continuous contours bend together. Local spectral peaks pull the
  // nearest section out, while overall energy controls the width of the fan.
  const steps=96
  const shape=new Float32Array(steps+1)
  function draw(){
    const {width,height}=left
    pen.clearRect(0,0,width,height)
    if(audio)ribbons(width,height)
    else whiskers()
    mirror.clearRect(0,0,width,height)
    mirror.drawImage(left,0,0)
  }
  function ribbons(width:number,height:number){
    const strands=8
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
      pen.globalAlpha=edge ? .96 : .45
      pen.beginPath()
      for(let i=0;i<=steps;i++){
        const t=i/steps
        const angle=t*Math.PI*4-phase+depth*3.6
        const ripple=.76*Math.sin(angle)+.24*Math.sin(t*Math.PI*7+phase*.65+depth*2)
        pen.lineTo(t*width,height*(.5+.49*shape[i]*ripple))
      }
      pen.stroke()
    }
  }
  function resize(){
    dpr=Math.min(2,window.devicePixelRatio)
    left.width=right.width=Math.max(1,Math.round(left.clientWidth*dpr))
    left.height=right.height=Math.max(1,Math.round(left.clientHeight*dpr))
    function gradient(colors:string[]){
      const paint=pen.createLinearGradient(0,0,left.width,0)
      colors.forEach((color,i)=>paint.addColorStop(i/(colors.length-1),color))
      return paint
    }
    if(audio){
      ink=gradient(['#f966c900','#ff78cc','#ffc4e1','#c6b4ff','#c6b4ff00'])
      light=gradient(['#fff0f800','#ffbae7','#fff7ec','#d8d1ff','#fff0f800'])
    }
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
