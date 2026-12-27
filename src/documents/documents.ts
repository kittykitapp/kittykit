import {countBand, track} from '../analytics/analytics'
import {extension, kindOf, sizeLabel} from '../files/files'

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}

export function details(view: HTMLElement, file: File, message = 'No preview for this file. Download the original to open it in another app.') {
  track('preview_unavailable')
  const label = extension(file.name).toUpperCase() || file.type || 'File'
  const note = element('div')
  note.className = 'details'
  note.append(element('strong',label),element('span',message))
  view.replaceChildren(note)
}

function reader(signal: AbortSignal) {
  const body = element('div')
  body.className = 'document'
  const bar = element('div')
  bar.className = 'reader-bar'
  const expand = element('button','Expand')
  expand.className = 'expand'
  expand.setAttribute('aria-expanded','false')
  const content = element('div')
  content.className = 'reading'
  content.tabIndex = 0
  let scrollY=0
  const toggle = () => {
    if (!body.classList.contains('expanded')) scrollY=window.scrollY
    const expanded = body.classList.toggle('expanded')
    track(expanded?'reader_expand':'reader_collapse')
    expand.textContent = expanded ? 'Collapse' : 'Expand'
    expand.setAttribute('aria-expanded',String(expanded))
    if (!expanded) window.scrollTo(0,scrollY)
  }
  expand.onclick = toggle
  window.addEventListener('keydown',event => {
    if (event.defaultPrevented || event.key !== 'Escape' || !body.classList.contains('expanded') || document.querySelector('dialog[open]')) return
    if (event.target instanceof HTMLInputElement && event.target.type === 'search' && event.target.value) return
    toggle()
    expand.focus({preventScroll:true})
  },{signal})
  bar.append(expand)
  body.append(bar, content)
  return {body, bar, content}
}

export function pager() {
  const group = element('div')
  group.className = 'pages'
  const previous = element('button')
  const next = element('button')
  previous.setAttribute('aria-label','Previous page')
  next.setAttribute('aria-label','Next page')
  const label = element('span')
  label.setAttribute('role','status')
  group.append(previous,label,next)
  return {group,previous,label,next}
}

type Reader = ReturnType<typeof reader>
const pageSize = 40
const maxEntries = 10_000
const maxDirectoryRead = 16*1024*1024

async function archive({body,bar,content}: Reader, file: File, signal: AbortSignal) {
  const {BlobReader, ZipReader} = await import('@zip.js/zip.js')
  signal.throwIfAborted()
  class DirectoryReader extends BlobReader {
    readUint8Array(index: number, length: number) {
      signal.throwIfAborted()
      if (length > maxDirectoryRead) throw new Error('Archive directory too large')
      return super.readUint8Array(index,length)
    }
  }
  const zip = new ZipReader(new DirectoryReader(file),{useWebWorkers:false})
  const items: {name:string, size:string}[] = []
  let truncated = false
  try {
    // Keep only display metadata. Never extract, execute or preview entries.
    for await (const item of zip.getEntriesGenerator()) {
      signal.throwIfAborted()
      if (items.length === maxEntries) {
        truncated = true
        break
      }
      const name = item.filename.length > 512 ? item.filename.slice(0,256)+'…'+item.filename.slice(-255) : item.filename
      items.push({name, size:item.directory ? 'Folder' : sizeLabel(item.uncompressedSize)})
      if (items.length % 250 === 0) await new Promise(resolve => setTimeout(resolve,0))
    }
  } finally { await zip.close() }
  signal.throwIfAborted()
  body.dataset.entries = items.length.toLocaleString()+(truncated ? '+' : '')
  const search = element('input')
  search.type = 'search'
  search.placeholder = 'Find a file'
  search.setAttribute('aria-label','Find a file')
  search.autocomplete = 'off'
  search.spellcheck = false
  const {group,previous,label,next} = pager()
  const list = element('ul')
  const empty = element('p','No matching files')
  group.classList.add('archive-pages')
  if (items.length > 8) {
    bar.prepend(search)
    bar.after(group)
  } else bar.prepend(group)
  if (truncated) content.append(element('small','Searching the first 10,000 entries only'))
  content.append(list,empty)
  let matches = items
  let start = 0
  function show(offset: number) {
    if (offset!==start)track('reader_page',{direction:offset>start?'next':'previous'})
    start = offset
    const end = Math.min(start+pageSize,matches.length)
    const total = matches.length.toLocaleString()
    label.textContent = !items.length ? 'Empty archive' : matches.length > pageSize
      ? (start+1).toLocaleString()+'–'+end.toLocaleString()+' of '+total
      : total+(matches.length === 1 ? ' item' : ' items')
    previous.hidden = next.hidden = matches.length <= pageSize
    previous.disabled = start === 0
    next.disabled = end === matches.length
    list.replaceChildren()
    empty.hidden = !items.length || matches.length > 0
    for (const item of matches.slice(start,end)) {
      const row = element('li')
      row.append(element('bdi',item.name),element('span',item.size))
      list.append(row)
    }
    content.scrollTop = 0
  }
  previous.onclick = () => show(start-pageSize)
  next.onclick = () => show(start+pageSize)
  let searchTimer = 0
  signal.addEventListener('abort',()=>clearTimeout(searchTimer),{once:true})
  search.oninput = () => {
    const query = search.value.toLowerCase().trim()
    matches = query ? items.filter(item => item.name.toLowerCase().includes(query)) : items
    clearTimeout(searchTimer)
    if (query) searchTimer=window.setTimeout(()=>track('archive_search',{count_band:countBand(matches.length)}),600)
    start=0
    show(0)
  }
  show(0)
}

export async function documentPreview(view: HTMLElement, file: File, signal: AbortSignal) {
  const kind = kindOf(file)
  const ext=extension(file.name)
  const office=['docx','xlsx','pptx'].includes(ext) && (kind==='file' || kind==='zip')
  if (kind === 'file' && !office) return details(view,file)
  const controls = reader(signal)
  const {body,bar,content} = controls
  if(office){
    const {officePreview}=await import('./office')
    const {title,preview}=await officePreview(ext,file,signal)
    bar.prepend(element('span',title))
    content.append(preview)
  } else if (kind === 'text') {
    const text = await file.slice(0,96*1024).text()
    signal.throwIfAborted()
    if (text.includes('\0')) return details(view,file)
    const {textPreview}=await import('./text-preview')
    signal.throwIfAborted()
    await textPreview(bar,content,file,text,file.size>96*1024)
  } else if (kind === 'zip') {
    await archive(controls,file,signal)
  } else if (kind === 'pdf') {
    // PDF.js reserves the file's length even when it only requests page
    // ranges. Keep Save available while the visitor chooses to open a big PDF.
    if(file.size>96*1024*1024){
      const holder=element('div')
      holder.className='details'
      const open=element('button','Preview PDF')
      open.className='largeDocument'
      holder.append(element('strong','PDF · '+sizeLabel(file.size)),element('span','On a phone, saving first can use less memory.'),open)
      view.replaceChildren(holder)
      await new Promise<void>((resolve,reject)=>{
        const cancel=()=>reject(signal.reason)
        signal.addEventListener('abort',cancel,{once:true})
        open.onclick=()=>{
          signal.removeEventListener('abort',cancel)
          holder.replaceChildren(element('span','Opening the first page…'))
          resolve()
        }
      })
      signal.throwIfAborted()
    }
    const {renderPDF} = await import('./pdf')
    signal.throwIfAborted()
    body.dataset.pages = (await renderPDF(bar,content,pager(),file,signal)).toLocaleString()
  } else return details(view,file)
  signal.throwIfAborted()
  view.replaceChildren(body)
}
