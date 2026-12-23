import type {Candidate} from './discovery'

// Show the destination and only fetch the file the visitor selects.
export function choose(files: Candidate[], source: URL, signal: AbortSignal) {
  signal.throwIfAborted()
  if (files.length === 1 && files[0].url.origin === source.origin) return Promise.resolve(files[0].url)
  const dialog = document.getElementById('choices') as HTMLDialogElement
  const list = dialog.querySelector('select')!
  const open = dialog.querySelector<HTMLButtonElement>('#fetchSource')!
  const skip = dialog.querySelector<HTMLButtonElement>('#skip')!
  list.hidden = files.length === 1
  dialog.querySelector('h3')!.textContent = list.hidden ? 'Open this file?' : 'Choose a file or quality'
  const update = () => {
    const {url} = files[list.selectedIndex]
    dialog.querySelector('p')!.textContent = 'KittyKit will get it directly from ' + url.host + '.'
  }
  return new Promise<URL>((resolve, reject) => {
    function finish(url?: URL) {
      dialog.oncancel = open.onclick = skip.onclick = list.onchange = null
      signal.removeEventListener('abort', cancel)
      dialog.close()
      list.replaceChildren()
      if (url) resolve(url)
      else reject(new DOMException('Selection cancelled', 'AbortError'))
    }
    const cancel = () => finish()
    files.forEach(({url, label}, index) => {
      let name = url.pathname.split('/').pop() || 'File ' + (index+1)
      try { name = decodeURIComponent(name) } catch { /* Use original path segment. */ }
      list.add(new Option(label || name.replace(/\p{C}/gu, '').slice(0, 90), String(index)))
    })
    update()
    list.onchange = update
    open.onclick = () => finish(files[list.selectedIndex].url)
    skip.onclick = cancel
    dialog.oncancel = cancel
    signal.addEventListener('abort', cancel, {once: true})
    dialog.showModal()
  })
}
