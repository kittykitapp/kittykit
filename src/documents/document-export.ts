import {archiveCopy,zipCopy} from '../files/file-zip'
import {kindOf} from '../files/files'

type Report=(percent:number)=>void

function pageList(value:string,count:number){
  const pages=new Set<number>()
  for(const part of value.split(',')){
    const match=part.match(/^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/)
    if(!match)return
    const a=Number(match[1]),b=Number(match[2] || match[1])
    if(a<1 || b>count || a>b)return
    for(let i=a;i<=b;i++)pages.add(i-1)
  }
  return Array.from(pages)
}

export function choosePages(content:HTMLElement,signal:AbortSignal){
  return new Promise<number[]|undefined>(resolve=>{
    const count=Number(content.dataset.count)
    const dialog=document.createElement('dialog')
    dialog.id='pageRange'
    dialog.setAttribute('aria-labelledby','rangeTitle')
    dialog.innerHTML='<h3 id="rangeTitle">Extract Pages</h3><p id="rangeHint"></p><input autofocus aria-label="Pages" aria-describedby="rangeHint rangeError" maxlength="512" autocomplete="off" spellcheck="false"><p id="rangeError" role="alert"></p><div><button>Cancel</button><button>Extract</button></div>'
    const input=dialog.querySelector('input')!
    const [cancel,submit]=dialog.querySelectorAll('button')
    const message=dialog.querySelector('#rangeError')!
    dialog.querySelector('#rangeHint')!.textContent=count===1?'This file has one page.':
      'Choose pages from 1 to '+count+'. '+(count>3?'Try 1–2, 4 or a single page.':'Try 1–2.')
    input.value=content.dataset.page || '1'
    let pages:number[]|undefined
    const close=()=>dialog.close()
    dialog.onclose=()=>{
      signal.removeEventListener('abort',close)
      dialog.remove()
      resolve(pages)
    }
    cancel.onclick=close
    submit.onclick=()=>{
      pages=pageList(input.value,count)
      if(pages)return close()
      input.setAttribute('aria-invalid','true')
      message.textContent='Enter a page or range between 1 and '+count+'.'
      input.focus()
    }
    input.oninput=()=>{
      message.textContent=''
      input.removeAttribute('aria-invalid')
    }
    input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();submit.click()}}
    signal.addEventListener('abort',close,{once:true})
    document.body.append(dialog)
    dialog.showModal()
    input.select()
  })
}

export function printPreview(content:HTMLElement){
  // Only clone the inert, already rendered preview. Do not open another URL.
  const printable=content.firstElementChild?.cloneNode(true) as HTMLElement|undefined
  if(!printable)return
  const view=document.createElement('div')
  view.className='printPreview reading'
  view.append(printable)
  document.body.append(view)
  const clean=()=>view.remove()
  window.addEventListener('afterprint',clean,{once:true})
  try{window.print()}catch{clean()}
}

export async function documentExport(file:File,content:HTMLElement,action:string,signal:AbortSignal,report:Report,pages?:number[]){
  const base=file.name.replace(/\.[^.]+$/,'') || 'KittyKit'
  const pdf=kindOf(file)==='pdf'
  if(action==='page-png'){
    const canvas=content.querySelector('canvas')
    if(!canvas || canvas.hidden || content.hasAttribute('aria-busy'))throw Error('Wait for the page to finish loading.')
    const name=base+'-page-'+content.dataset.page+'.png'
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
    if(!blob)throw Error('Couldn’t create this image.')
    return {blob,name}
  }
  if(action==='text'){
    const text=pdf?await (await import('./pdf')).pdfText.get(content)?.(signal,report):content.innerText
    if(!text?.trim())throw Error('No readable text in this preview.')
    return {name:base+'-text.txt',blob:new Blob([text],{type:'text/plain;charset=utf-8'})}
  }
  if(!pdf)return zipCopy(file,signal,report)
  // Large PDF compression can stream the original into ZIP instead of
  // reserving another copy of its entire contents in a phone's JS heap.
  if(action==='compress' && file.size>96*1024*1024)return zipCopy(file,signal,report)
  const {PDFDocument,PDFName}=await import('pdf-lib')
  signal.throwIfAborted()
  const source=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false})
  signal.throwIfAborted()
  const count=source.getPageCount()
  const serialize=async(doc:typeof source)=>{
    const data=await doc.save({useObjectStreams:true,updateFieldAppearances:false})
    signal.throwIfAborted()
    return new Blob([data as Uint8Array<ArrayBuffer>],{type:'application/pdf'})
  }
  if(action==='compress'){
    // Do not rewrite a signed document or a form. ZIP keeps its bytes intact.
    if(!source.catalog.has(PDFName.of('AcroForm')) && !source.catalog.has(PDFName.of('Perms'))){
      const blob=await serialize(source)
      if(blob.size<file.size)return {blob,name:base+'-compressed.pdf'}
    }
    return zipCopy(file,signal,report)
  }
  const copy=async(indices:number[])=>{
    signal.throwIfAborted()
    const result=await PDFDocument.create()
    const selection=await result.copyPages(source,indices)
    for(const page of selection)result.addPage(page)
    return serialize(result)
  }
  if(action==='extract' && pages?.length){
    return {name:base+'-selection.pdf',blob:await copy(pages)}
  }
  if(action!=='split')throw Error('Choose a page range first.')
  async function* parts(){
    for(let i=0;i<count;i++){
      const name='Page '+String(i+1).padStart(String(count).length,'0')+'.pdf'
      yield {name,blob:await copy([i])}
      report(Math.floor((i+1)*100/count))
    }
  }
  return {name:base+'-pages.zip',blob:await archiveCopy(parts(),signal)}
}
