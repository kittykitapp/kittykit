import { convert, converterURL, download, type Output } from './media'

type Progress = (percent: number, label: string) => void
type Target = 'mp3' | number
interface View {
  progress: Progress
  preview: (file: Output, others: Target[]) => void
  preparing: (key: Target, label: string) => void
  complete: (key: Target, file: Output) => void
  duplicate: (key: Target) => void
  failed: (key: Target, message: string) => void
}

// A single converter runs at a time. Reuse the preview as the first save
// option, then reuse its soundtrack for the MP3 and every separate video.
export async function prepare(input: string | File, signal: AbortSignal, view: View) {
  signal.throwIfAborted()
  const source = typeof input === 'string' ? await download(input, signal, view.progress) : { file: input }
  signal.throwIfAborted()
  view.progress(-1, 'Loading converter')
  const wasm = await converterURL(signal)
  try {
    const first = await convert(source, 'preview', wasm, signal, view.progress)
    signal.throwIfAborted()
    const done = new Set([first.resolution])
    const others: Target[] = []
    if (first.format === 'mp4') {
      if (first.hasAudio) others.push('mp3')
      // A site may advertise different dimensions from the ones we measured.
      const sizes = new Set(source.qualities)
      others.push(...[...sizes].filter(q => q !== source.resolution && !done.has(q)).sort((a, b) => b - a))
    }
    view.preview(first, others)
    for (const key of others) {
      signal.throwIfAborted()
      const progress: Progress = (pct, label) => {
        if (!signal.aborted) view.preparing(key, pct > 0 && pct < 100 ? pct + '%' : label)
      }
      try {
        if (key !== 'mp3' && done.has(key)) {
          view.duplicate(key)
          continue
        }
        const inputs = key !== 'mp3' && typeof input === 'string'
          ? await download(input, signal, progress, key, source.audioFile) : source
        const output = await convert(inputs, key === 'mp3' ? 'mp3' : 'mp4', wasm, signal, progress)
        signal.throwIfAborted()
        if (output.format === 'mp4' && done.has(output.resolution)) {
          view.duplicate(key)
          continue
        }
        done.add(output.resolution)
        view.complete(key, output)
      } catch (error) {
        signal.throwIfAborted()
        view.failed(key, error instanceof Error ? error.message : 'Couldn’t prepare this file.')
      }
    }
  } finally {
    if (wasm.startsWith('blob:')) URL.revokeObjectURL(wasm)
  }
}
