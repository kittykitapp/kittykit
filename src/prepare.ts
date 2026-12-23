import { convert, converterURL, type Output } from './media'

type Progress = (percent: number, label: string) => void
interface View {
  progress: Progress
  preview: (file: Output, others: string[]) => void
  preparing: (key: string, label: string) => void
  complete: (key: string, file: Output) => void
  failed: (key: string, message: string) => void
}

// Reuse the local source and WASM URL, running only one encoder at a time.
export async function prepare(file: File, signal: AbortSignal, view: View) {
  signal.throwIfAborted()
  const wasm = await converterURL(signal)
  try {
    const first = await convert({file}, 'preview', wasm, signal, view.progress)
    signal.throwIfAborted()
    const audio = first.format === 'mp4' && first.hasAudio
    view.preview(first, audio ? ['mp3'] : [])
    if (!audio) return
    try {
      const output = await convert({file}, 'mp3', wasm, signal, (pct, label) => {
        if (!signal.aborted) view.preparing('mp3', pct > 0 && pct < 100 ? pct + '%' : label)
      })
      signal.throwIfAborted()
      view.complete('mp3', output)
    } catch (error) {
      signal.throwIfAborted()
      view.failed('mp3', error instanceof Error ? error.message : 'Couldn’t prepare the soundtrack.')
    }
  } finally {
    if (wasm.startsWith('blob:')) URL.revokeObjectURL(wasm)
  }
}
