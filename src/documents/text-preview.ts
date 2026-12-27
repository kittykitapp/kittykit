import type {Token,Tokens} from 'marked'
import {extension} from '../files/files'
import {track} from '../analytics/analytics'

function node<K extends keyof HTMLElementTagNameMap>(tag:K,text=''){
  const el=document.createElement(tag)
  el.textContent=text
  return el
}

// Only construct known elements. Never parse the file as HTML, resolve a
// relative URL against KittyKit, or fetch a document's embedded resources.
async function markdown(text:string){
  const {lexer}=await import('marked')
  const paper=node('article')
  paper.className='prose'
  const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0'}
  let budget=10000
  function render(parent:HTMLElement,tokens:Token[]){
    for(const token of tokens){
      if(--budget<0)throw Error('Too many elements')
      switch(token.type){
        case 'space':case 'def':break
        case 'html':case 'escape':parent.append(token.text);break
        case 'text':
          if(token.tokens)render(parent,token.tokens ?? [])
          else parent.append(token.text.replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_:string,key:string)=>entities[key]))
          break
        case 'hr':case 'br':parent.append(node(token.type));break
        case 'code':{
          const block=node('pre')
          block.append(node('code',token.text))
          parent.append(block)
          break
        }
        case 'codespan':parent.append(node('code',token.text));break
        case 'image':{
          const alt=node('span',token.text || 'Image')
          alt.className='imageAlt'
          parent.append(alt)
          break
        }
        case 'link':{
          let target:URL|undefined
          try{target=new URL(token.href)}catch{/* Display the label only. */}
          if(!target || !['https:','http:'].includes(target.protocol) || target.username || target.password){
            render(parent,token.tokens ?? [])
            break
          }
          const link=node('a')
          link.href=target.href
          link.title=target.hostname
          link.target='_blank'
          link.rel='noopener noreferrer'
          render(link,token.tokens ?? [])
          parent.append(link)
          break
        }
        case 'checkbox':{
          const box=node('input')
          box.type='checkbox'
          box.disabled=true
          box.checked=token.checked
          parent.append(box,' ')
          break
        }
        case 'list':{
          const list=token.ordered?node('ol'):node('ul')
          if(list instanceof HTMLOListElement)list.start=token.start
          for(const item of token.items){
            const li=node('li')
            if(item.task)li.className='checkItem'
            render(li,item.tokens)
            list.append(li)
          }
          parent.append(list)
          break
        }
        case 'table':{
          const wrap=node('div')
          wrap.className='tableWrap'
          const table=node('table')
          function cells(row:HTMLTableRowElement,cells:Tokens.TableCell[]){
            for(const cell of cells){
              if(--budget<0)throw Error('Too many cells')
              const td=node(cell.header?'th':'td')
              if(cell.align)td.style.textAlign=cell.align
              render(td,cell.tokens)
              row.append(td)
            }
          }
          cells(table.createTHead().insertRow(),token.header)
          const body=table.createTBody()
          for(const row of token.rows)cells(body.insertRow(),row)
          wrap.append(table)
          parent.append(wrap)
          break
        }
        case 'heading':case 'paragraph':case 'strong':case 'em':case 'del':case 'blockquote':{
          const tag=token.type==='paragraph'?'p':token.type==='heading'?'h'+token.depth:token.type
          const child=document.createElement(tag)
          render(child,token.tokens ?? [])
          parent.append(child)
          break
        }
        default:parent.append(token.raw)
      }
    }
  }
  render(paper,lexer(text,{gfm:true}))
  return paper
}

// Preserve the exact spelling of large numbers, repeated keys and strings.
// JSON.parse validates, but we never stringify its potentially rounded result.
function prettyJson(text:string){
  JSON.parse(text)
  const tokens=text.match(/"(?:\\.|[^"\\])*"|[{},:\[\]]|[^\s{},:\[\]"]+/g)!
  const pre=node('pre')
  pre.className='json'
  let depth=0
  const newline=()=>'\n'+'  '.repeat(depth)
  let output=''
  for(const [i,token] of tokens.entries()){
    if(token==='{' || token==='['){
      output+=token
      if(++depth>50)throw Error('Too deeply nested')
      if(!['}',']'].includes(tokens[i+1]))output+=newline()
    }else if(token==='}' || token===']'){
      depth--
      if(!['{','['].includes(tokens[i-1]))output+=newline()
      output+=token
    }else if(token===',')output+=','+newline()
    else if(token===':')output+=': '
    else output+=token
    if(output.length>512*1024)throw Error('Too large to indent')
  }
  pre.textContent=output
  return pre
}

export function grid(rows:string[][],limited:boolean){
  const wrap=node('div')
  wrap.className='sheet'
  if(limited)wrap.append(node('small','Showing up to 200 rows and 30 columns.'))
  const table=node('table')
  const body=table.createTBody()
  const columns=rows.reduce((n,row)=>Math.max(n,row.length),0)
  for(const [index,values] of rows.entries()){
    const row=body.insertRow()
    const label=node('th',String(index+1))
    label.scope='row'
    row.append(label)
    for(let i=0;i<columns;i++)row.insertCell().textContent=values[i] || ''
  }
  wrap.append(table)
  return wrap
}

function separated(text:string,separator:string){
  const rows:string[][]=[]
  let limited=false,row:string[]=[],value='',quoted=false
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='"' && (quoted || !value)){
      if(quoted && text[i+1]==='"'){value+='"';i++}
      else quoted=!quoted
    }else if(!quoted && (c===separator || c==='\r' || c==='\n')){
      if(row.length<30)row.push(value)
      else limited=true
      value=''
      if(c!==separator){
        if(c==='\r' && text[i+1]==='\n')i++
        rows.push(row)
        row=[]
        if(rows.length>=200){limited ||= i+1<text.length;break}
      }
    }else value+=c
  }
  if(quoted)throw Error('Incomplete quoted cell')
  if(row.length || value){
    if(row.length<30)row.push(value)
    else limited=true
    rows.push(row)
  }
  return grid(rows,limited)
}

export async function textPreview(bar:HTMLElement,content:HTMLElement,file:File,text:string,truncated:boolean){
  const ext=extension(file.name)
  const raw=node('pre',text)
  raw.className='sourceText'
  let formatted:HTMLElement|undefined
  let title='Text'
  try{
    if(['md','markdown'].includes(ext) || /\/(?:x-)?markdown$/.test(file.type)){
      title='Markdown'
      formatted=await markdown(text)
    }else if(ext==='csv' || ext==='tsv' || ['text/csv','text/tab-separated-values'].includes(file.type)){
      const tab=ext==='tsv' || file.type==='text/tab-separated-values'
      title=tab?'TSV':'CSV'
      formatted=separated(text,tab?'\t':',')
    }else if(ext==='json' || file.type==='application/json'){
      title='JSON'
      if(!truncated)formatted=prettyJson(text)
    }
  }catch{/* Keep the original text readable if formatting failed. */}
  bar.prepend(node('span',title))
  if(truncated)bar.after(node('small','First 96 KiB shown. Download for the full file.'))
  if(!formatted){content.append(raw);return}
  const toggle=node('button','Source')
  toggle.className='sourceToggle'
  toggle.onclick=()=>{
    const source=content.contains(formatted)
    track(source?'reader_source':'reader_preview')
    content.replaceChildren(source?raw:formatted)
    content.scrollTop=content.scrollLeft=0
    toggle.textContent=source?'Preview':'Source'
  }
  bar.querySelector('.expand')!.before(toggle)
  content.append(formatted)
}
