import {extname} from 'node:path'
import {prepareLink,publicHost} from '../handoff.js'
import {githubContents,linkedAsset,routes,shareDestination,socialPost} from './catalog.js'
import {origin,withApp} from './convert.js'
import {download} from './download.js'
import {attachTransport,fileLimit,transfer,type Transport} from './transport.js'

export type MediaRequest={url:string,format?:'original'|'mp4'|'mp3',item?:number}
export type Delivery={suffix:string,source:string,host:string,originalFormat?:string}
export const platforms=routes.map(row=>row.platform)
export const knownSources=new Set(['Direct','Cobalt',...routes.flatMap(row=>row.sources)])

export function destination(raw:string){
  if(!publicHost(raw))return
  const url=shareDestination(raw)
  if(!publicHost(url))return
  return new URL(url)
}

// Reuse the packaged web application's entire selection, verification and
// conversion path. Neither web hosting nor its analytics iframe is loaded.
export async function getMedia(input:MediaRequest,output:string,signal:AbortSignal,send:Transport=transfer):Promise<Delivery>{
  const url=destination(input.url)
  if(!url)throw Error()
  const host=url.hostname
  const post=socialPost(url)
  const format=input.format??'original'
  const item=input.item??1
  const viewer=linkedAsset(url) || githubContents(url) ||
    ['drive.google.com','docs.google.com','www.dropbox.com','dropbox.com','commons.wikimedia.org'].includes(host)
  if(!post && !viewer && format==='original'){
    if(item!==1)throw Error()
    const suffix=await download(url.href,output,signal,fileLimit)
    return {suffix,source:'Direct',host}
  }
  const handoff=prepareLink(url.href)
  if(!handoff)throw Error()
  return withApp(signal,async page=>{
    await attachTransport(page,signal,send)
    await page.goto(origin+'/'+new URL(handoff.link).hash)
    const result=page.locator('#download[href^="blob:"]')
    const terminal='#download[href^="blob:"], .adFreeFile.unavailable, .fileHandoff, #choices[open]'
    let chosen=false
    for(;;){
      await page.waitForSelector(terminal,{state:'attached',timeout:290000})
      if(await result.count())break
      if(chosen || !await page.locator('#choices[open]').count())throw Error()
      const options=page.locator('#pickSourceOptions [role=option]')
      if(item>await options.count())throw Error()
      if(item>1){
        await page.locator('#pickSource').click()
        await options.nth(item-1).click()
      }
      chosen=true
      await page.locator('#fetchSource').click()
    }
    if(!chosen && item>1)throw Error()
    const source=post?await page.locator('#fileDetails').getAttribute('data-source'):'Direct'
    if(!source || !knownSources.has(source))throw Error()
    const original=await result.getAttribute('href')
    const ext=extname(await result.getAttribute('download')||'').slice(1).toLowerCase()
    if(format!=='original' && format!==ext){
      const option=page.locator('#formatOptions [data-value="'+format+'"]')
      if(!await option.count())throw Error()
      await page.locator('#format').click()
      await option.click()
      await result.waitFor({state:'attached',timeout:290000})
      if(original===await result.getAttribute('href') || await option.getAttribute('aria-selected')!=='true')throw Error()
    }
    const [file]=await Promise.all([page.waitForEvent('download'),result.click()])
    const suffix=extname(file.suggestedFilename()).slice(1).toLowerCase()
    if(!/^(mp4|webm|mov|mkv|mp3|m4a|ogg|wav|flac|aac|png|jpe?g|gif|webp|avif|bmp|pdf|txt|json|csv|zip|docx|xlsx|pptx)$/.test(suffix))throw Error()
    if(format!=='original' && suffix!==format)throw Error()
    await file.saveAs(output)
    return {suffix,source,host,originalFormat:ext}
  })
}
