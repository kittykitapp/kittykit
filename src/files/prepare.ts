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

export async function imageCopy(img: HTMLImageElement, name: string, format: string, signal: AbortSignal, quality=.93) {
  await img.decode()
  signal.throwIfAborted()
  if (img.naturalWidth * img.naturalHeight > 32_000_000) throw Error('This image is too large to convert here.')
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')!
  if (format === 'jpeg') {
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.drawImage(img, 0, 0)
  const type = 'image/' + format
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
  signal.throwIfAborted()
  if (!blob || blob.type !== type) throw Error('This browser can’t make that format. Choose another one.')
  return {blob, name: name.replace(/\.[^.]+$/, '') + '.' + format}
}
