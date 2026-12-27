import {track} from '../analytics/analytics'
import {getDocument, GlobalWorkerOptions, PDFDataRangeTransport} from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type {pager} from './documents'

GlobalWorkerOptions.workerSrc = worker

type ReadText=(signal:AbortSignal,report:(percent:number)=>void)=>Promise<string>
export const pdfText=new WeakMap<HTMLElement,ReadText>()

// PDF.js asks for offsets in the local File, never the source URL.
class FileRanges extends PDFDataRangeTransport {
  private stopped = false
  constructor(private file: File) {
    super(file.size,null)
  }
  async requestDataRange(begin: number, end: number) {
    try {
      const bytes = await this.file.slice(begin,end).arrayBuffer()
      if (!this.stopped) this.onDataRange(begin,new Uint8Array(bytes))
    } catch {
      if (!this.stopped) this.onDataRange(begin,null)
    }
  }
  abort() { this.stopped = true }
}

export async function renderPDF(bar: HTMLElement, content: HTMLElement, controls: ReturnType<typeof pager>, file: File, signal: AbortSignal) {
  const task = getDocument({
    range:new FileRanges(file), disableAutoFetch:true, disableStream:true,
    useWasm:false, maxImageSize:16_000_000, enableXfa:false,
  })
  const release = () => { void task.destroy().catch(()=>{}) }
  signal.addEventListener('abort',release,{once:true})
  const pdf = await task.promise.catch(error => { release(); throw error })
  signal.throwIfAborted()
  // Reuse the reader's local range transport for text. No second PDF buffer.
  pdfText.set(content,async (job,report)=>{
    const pages:string[]=[]
    let length=0
    for(let i=1;i<=pdf.numPages;i++){
      job.throwIfAborted()
      const page=await pdf.getPage(i)
      const text=await page.getTextContent()
      const lines=text.items.map(item=>'str' in item?item.str+(item.hasEOL?'\n':' '):'').join('').trim()
      length+=lines.length
      if(length>8*1024*1024)throw Error('Too much text to export on this device.')
      pages.push(lines)
      report(Math.floor(i*100/pdf.numPages))
    }
    if(!length)throw Error('No selectable text. This PDF may be a scan.')
    return pages.join('\n\n')
  })
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role','img')
  const {group,previous,label,next} = controls
  const input = document.createElement('input')
  input.setAttribute('aria-label','Page number')
  input.inputMode = 'numeric'
  input.enterKeyHint = 'go'
  input.maxLength = String(pdf.numPages).length
  input.style.width = Math.max(2,input.maxLength+1)+'ch'
  input.onfocus = () => input.select()
  const zoom = document.createElement('button')
  zoom.textContent = '2×'
  zoom.className = 'zoom'
  zoom.setAttribute('aria-label','Zoom in')
  zoom.onclick = () => {
    const large = content.classList.toggle('zoomed')
    track('reader_zoom',{direction:large?'in':'out'})
    zoom.textContent = large ? 'Fit' : '2×'
    zoom.setAttribute('aria-label',large ? 'Fit width' : 'Zoom in')
    if (!large) content.scrollLeft = 0
  }
  if (pdf.numPages > 1) {
    label.before(input)
    label.textContent = '/ '+pdf.numPages
    bar.prepend(group,zoom)
  } else bar.prepend(zoom)
  const errorNote = document.createElement('p')
  errorNote.textContent = 'Couldn’t show this page. Try another page or download the PDF.'
  errorNote.hidden = true
  content.append(canvas,errorNote)
  let current = 1
  async function draw(number: number) {
    if (input.disabled || signal.aborted) return
    input.disabled = previous.disabled = next.disabled = true
    input.value = String(number)
    if(number!==current)track('reader_page',{direction:Math.abs(number-current)>1?'jump':number>current?'next':'previous'})
    current = number
    content.dataset.page=String(current)
    content.dispatchEvent(new Event('readerpage'))
    content.setAttribute('aria-busy','true')
    try {
      const page = await pdf.getPage(number)
      signal.throwIfAborted()
      const {width,height} = page.getViewport({scale:1})
      const viewport = page.getViewport({scale:Math.min(1800/width,2400/height,3)})
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({canvas,viewport}).promise.finally(() => page.cleanup())
      signal.throwIfAborted()
      canvas.setAttribute('aria-label','PDF page '+current+' of '+pdf.numPages)
      canvas.hidden = false
      errorNote.hidden = true
    } catch {
      if (signal.aborted) return
      canvas.hidden = true
      errorNote.hidden = false
    } finally {
      content.scrollTop = content.scrollLeft = 0
      content.removeAttribute('aria-busy')
      input.disabled = false
      previous.disabled = current <= 1
      next.disabled = current >= pdf.numPages
    }
  }
  previous.onclick = () => void draw(current-1)
  next.onclick = () => void draw(current+1)
  input.onkeydown = event => {
    if (event.key === 'Enter') input.blur()
  }
  input.onchange = () => {
    const number = Number(input.value)
    if (Number.isInteger(number) && number >= 1 && number <= pdf.numPages && number !== current) void draw(number)
    else input.value = String(current)
  }
  content.dataset.count=String(pdf.numPages)
  await draw(1)
  return pdf.numPages
}
