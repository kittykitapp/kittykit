import {convert, converterURL, type Format} from '../media/media'

// Keep the loader in the open tab across builds. The FFmpeg worker and WASM
// are still started only when a preview or selected export needs conversion.
export async function encode(file: File, target: Format | 'preview' | 'join', signal: AbortSignal,
  report: (label: string, percent?: number) => void, resolution?: number, audioFile?:File, audioKbps?:number) {
  if (import.meta.env.MODE === 'design-kit') throw Error('Open the KittyKit app to convert video or audio.')
  signal.throwIfAborted()
  report('Loading converter…')
  const wasm = await converterURL(signal)
  try {
    return await convert({file, resolution, audioFile, audioKbps}, target, wasm, signal, (pct, label) => {
      if (!signal.aborted) report(label + (pct > 0 ? ' ' + pct + '%' : '…'),pct)
    })
  } finally {
    if (wasm.startsWith('blob:')) URL.revokeObjectURL(wasm)
  }
}

export async function imageCopy(img: HTMLImageElement, name: string, format: string, signal: AbortSignal, quality=.93, compress=false) {
  await img.decode()
  signal.throwIfAborted()
  const pixels=img.naturalWidth*img.naturalHeight
  if (!compress && pixels>32_000_000) throw Error('This image is too large to convert here.')
  // Keep compression inside the canvas limits of mobile browsers.
  const scale=compress?Math.min(1,Math.sqrt(16_000_000/pixels),8192/Math.max(img.naturalWidth,img.naturalHeight)):1
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1,Math.floor(img.naturalWidth*scale))
  canvas.height = Math.max(1,Math.floor(img.naturalHeight*scale))
  const ctx = canvas.getContext('2d')
  if(!ctx)throw Error('This image is too large for this browser. The original is ready.')
  const encodeCanvas=(kind:string)=>new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/'+kind,quality))
  try{
    if (format === 'jpeg') {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    let blob = await encodeCanvas(format)
    signal.throwIfAborted()
    // Safari may return PNG for a WebP request. Keep alpha, and also try
    // JPEG for opaque photos. Never change an explicitly requested format.
    if(compress && format==='webp' && blob?.type!=='image/webp'){
      if(blob?.type!=='image/png')blob=await encodeCanvas('png')
      format='png'
      let opaque=true
      for(let y=0;opaque && y<canvas.height;y+=64){
        const rgba=ctx.getImageData(0,y,canvas.width,Math.min(64,canvas.height-y)).data
        for(let i=3;i<rgba.length;i+=4)if(rgba[i]!==255){opaque=false;break}
      }
      if(opaque){
        const jpeg=await encodeCanvas('jpeg')
        if(jpeg?.type==='image/jpeg' && (!blob || jpeg.size<blob.size)){
          format='jpeg'
          blob=jpeg
        }
      }
    }
    signal.throwIfAborted()
    if (!blob || blob.type !== 'image/'+format) throw Error('This browser can’t make that format. Choose another one.')
    return {blob, name: name.replace(/\.[^.]+$/, '') + '.' + format}
  }finally{
    canvas.width=canvas.height=0
  }
}
