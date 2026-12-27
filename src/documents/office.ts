import {BlobReader, ZipReader, type FileEntry} from '@zip.js/zip.js'
import {grid} from './text-preview'

// Read only the named XML parts needed for a text preview. Relationships can
// select a local ZIP member, never a network destination or an embedded object.
const elements=(root:Element|XMLDocument,name:string)=>Array.from(root.getElementsByTagNameNS('*',name))
const words=(el:Element)=>elements(el,'t').map(t=>t.textContent).join('')
const relationship='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const maxPart=2*1024*1024
export async function officePreview(ext:string,file:File,signal:AbortSignal){
  class LimitedReader extends BlobReader{
    readUint8Array(index:number,length:number){
      signal.throwIfAborted()
      if(length>16*1024*1024)throw Error('Large directory')
      return super.readUint8Array(index,length)
    }
  }
  const zip=new ZipReader(new LimitedReader(file),{useWebWorkers:false})
  const entries=new Map<string,FileEntry>()
  let remaining=4*maxPart
  async function read(path:string){
    signal.throwIfAborted()
    const entry=entries.get(path)
    if(!entry || entry.encrypted || entry.uncompressedSize>Math.min(maxPart,remaining))throw Error('Unavailable part')
    const decoder=new TextDecoder('utf-8',{fatal:true})
    let xml='',size=0
    await entry.getData(new WritableStream<Uint8Array>({write(chunk){
      size+=chunk.length
      remaining-=chunk.length
      if(size>maxPart || remaining<0)throw Error('Large part')
      xml+=decoder.decode(chunk,{stream:true})
    }}),{signal,checkSignature:true})
    xml+=decoder.decode()
    if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml))throw Error('Unsupported XML')
    const doc=new DOMParser().parseFromString(xml,'application/xml')
    if(doc.querySelector('parsererror'))throw Error('Invalid XML')
    return doc
  }
  try{
    let count=0
    for await(const item of zip.getEntriesGenerator()){
      if(++count>10000)throw Error('Large directory')
      if(!item.directory && /^(word|xl|ppt)\/.*\.(xml|rels)$/.test(item.filename))entries.set(item.filename,item)
    }
    const paper=document.createElement('article')
    paper.className='prose'
    function paragraphs(root:Element|XMLDocument){
      for(const p of elements(root,'p')){
        const text=words(p)
        if(!text.trim())continue
        const style=elements(p,'pStyle')[0]?.getAttribute('w:val') || ''
        const block=document.createElement(/^(title|heading1)$/i.test(style)?'h2':/^heading/i.test(style)?'h3':'p')
        block.textContent=text
        paper.append(block)
      }
    }
    if(ext==='docx'){
      paragraphs(await read('word/document.xml'))
      if(!paper.childElementCount)throw Error('No text')
      return {title:'Word · Text',preview:paper}
    }
    const slides=ext==='pptx'
    const dir=slides?'ppt':'xl'
    const main=slides?'presentation.xml':'workbook.xml'
    const doc=await read(dir+'/'+main)
    const links=elements(await read(dir+'/_rels/'+main+'.rels'),'Relationship')
    const targets=new Map(links.filter(r=>!r.hasAttribute('TargetMode') || r.getAttribute('TargetMode')==='Internal')
      .map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]))
    function part(el:Element){
      const id=el.getAttributeNS(relationship,'id') || el.getAttribute('r:id')
      const path=id && targets.get(id)
      if(!path)throw Error('No part')
      return read(path.startsWith('/')?path.slice(1):dir+'/'+path)
    }
    if(slides){
      const pages=elements(doc,'sldId')
      for(const [i,page] of pages.slice(0,50).entries()){
        const slide=await part(page)
        if(slide.documentElement.getAttribute('show')==='0' || !elements(slide,'t').length)continue
        const heading=document.createElement('h3')
        heading.textContent='Slide '+(i+1)
        paper.append(heading)
        paragraphs(slide)
      }
      if(!paper.childElementCount)throw Error('No text')
      return {title:pages.length>50?'First 50 slides · Text':'Slides · Text',preview:paper}
    }
    const sheet=elements(doc,'sheet').find(s=>!s.hasAttribute('state') || s.getAttribute('state')==='visible')
    if(!sheet)throw Error('No sheet')
    const strings=entries.has('xl/sharedStrings.xml')?elements(await read('xl/sharedStrings.xml'),'si').map(words):[]
    const rows:string[][]=[]
    let limited=false
    for(const row of elements(await part(sheet),'row')){
      const r=Number(row.getAttribute('r') || rows.length+1)
      if(!Number.isSafeInteger(r) || r<1 || r>200){limited=true;continue}
      if(row.getAttribute('hidden')==='1')continue
      while(rows.length<r)rows.push([])
      const values=rows[r-1]
      for(const cell of elements(row,'c')){
        const ref=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
        const col=ref?Array.from(ref).reduce((n,c)=>n*26+c.charCodeAt(0)-64,0):values.length+1
        if(col>30){limited=true;continue}
        const type=cell.getAttribute('t')
        const raw=elements(cell,'v')[0]?.textContent || ''
        while(values.length<col)values.push('')
        values[col-1]=type==='inlineStr'?words(cell):type==='s' && raw?strings[Number(raw)] || '':
          type==='b'?(raw==='1'?'TRUE':'FALSE'):raw
      }
    }
    if(!rows.length)throw Error('No rows')
    const preview=grid(rows,limited)
    const caption=document.createElement('small')
    caption.textContent=(sheet.getAttribute('name') || 'Sheet 1')+' · Raw values from the first visible sheet'
    preview.prepend(caption)
    return {title:'Spreadsheet',preview}
  }finally{await zip.close()}
}
