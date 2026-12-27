import {track,countBand} from '../analytics/analytics'
import {Menu} from './menu'
import type {Candidate} from '../sources/discovery'

const menu = new Menu('pickSource')

// Show the destination and only fetch the file the visitor selects.
export function choose(files: Candidate[], source: URL, signal: AbortSignal) {
  signal.throwIfAborted()
  if (files.length === 1 && files[0].url.origin === source.origin) return Promise.resolve(files[0].url)
  const dialog = document.getElementById('choices') as HTMLDialogElement
  const list = document.getElementById('pickSource')!
  const open = dialog.querySelector<HTMLButtonElement>('#fetchSource')!
  const skip = dialog.querySelector<HTMLButtonElement>('#skip')!
  list.hidden = files.length === 1
  dialog.querySelector('h3')!.textContent = list.hidden ? 'Open this file?' : 'Choose a file or quality'
  const update = () => {
    const {url} = files[Number(menu.value)]
    dialog.querySelector('p')!.textContent = 'KittyKit will get it directly from ' + url.host + '.'
  }
  return new Promise<URL>((resolve, reject) => {
    function finish(url?: URL) {
      dialog.oncancel = open.onclick = skip.onclick = null
      signal.removeEventListener('abort', cancel)
      dialog.close()
      menu.clear()
      if (signal.aborted === false)track(url?'source_select':'source_cancel',{count_band:countBand(files.length)})
      if (url) resolve(url)
      else reject(new DOMException('Selection cancelled', 'AbortError'))
    }
    const cancel = () => finish()
    files.forEach(({url, label}, index) => {
      let name = url.pathname.split('/').pop() || 'File ' + (index+1)
      try { name = decodeURIComponent(name) } catch { /* Use original path segment. */ }
      menu.add(String(index), label || name.replace(/\p{C}/gu, '').slice(0, 90))
    })
    update()
    menu.onChange = update
    open.onclick = () => finish(files[Number(menu.value)].url)
    skip.onclick = cancel
    dialog.oncancel = cancel
    signal.addEventListener('abort', cancel, {once: true})
    track('source_prompt',{count_band:countBand(files.length)})
    dialog.showModal()
  })
}
