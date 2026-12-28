// Run against the shipping build with local fixtures only.
import {strict as assert} from 'node:assert'
import {readFile} from 'node:fs/promises'
import {ZipReader,ZipWriter,TextReader,Uint8ArrayReader,Uint8ArrayWriter} from '@zip.js/zip.js'
import sharp from 'sharp'
import {PDFDocument} from 'pdf-lib'

async function archive(parts){
  const zip=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false})
  for(const [name,xml] of Object.entries(parts))await zip.add(name,new TextReader(xml))
  return Buffer.from(await zip.close())
}

export async function checkReaders(browser,origin){
  const pdf=await browser.newPage()
  await pdf.setContent('<p style="break-after:page">First</p><p>Second</p>')
  const bytes=await pdf.pdf()
  await pdf.close()
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:375,height:700},serviceWorkers:'block'})
  const errors=[]
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true}))
  await page.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(!url.protocol.startsWith('http') || url.origin===origin)return r.continue()
    errors.push(url.hostname)
    return r.abort()
  })
  const open=async(name,data,selector,mimeType='application/octet-stream')=>{
    await page.setInputFiles('#picker',{name,mimeType,buffer:Buffer.from(data)})
    await page.waitForSelector('#download[href]')
    await page.waitForSelector('#media '+selector)
    if(selector==='img')await page.locator('#media img').evaluate(img=>img.decode())
  }
  const home=async()=>{
    await page.click('#home')
    await page.waitForSelector('#entry form')
    assert.equal(await page.locator('#download[href],#downloadZip[href],.document,.soundViz').count(),0)
  }
  async function choose(name){
    await page.click('#format')
    await page.getByRole('option',{name,exact:true}).click()
  }
  async function output(suffix){
    await page.waitForSelector('#download[download$="'+suffix+'"]')
    const promise=page.waitForEvent('download')
    await page.click('#download')
    const result=await promise
    return readFile(await result.path())
  }
  const fit=async()=>{
    assert(await page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect()
      return document.documentElement.scrollWidth<=innerWidth && rect('#download').bottom<=innerHeight &&
        rect('.reader-bar').top>=0 && rect('.expand').right<=innerWidth && rect('.reading').height>=70 &&
        rect('.reading').bottom<=rect('#saves').top+1
    }),'Document controls must stay on screen')
  }
  try{
    await page.goto(origin)
    await page.waitForSelector('#file')
    await page.fill('form input','not submitted')
    await page.focus('#home')
    await page.keyboard.press('Enter')
    assert.equal(await page.inputValue('form input'),'not submitted')
    assert(await page.locator('form input').evaluate(e=>e===document.activeElement))
    await page.fill('form input','')
    await open('pages.pdf',bytes,'canvas[aria-label]')
    await page.click('.expand')
    await page.click('.zoom')
    for(const [width,height] of [[320,568],[390,844],[568,320],[1200,840]]){
      await page.setViewportSize({width,height})
      await fit()
      assert(await page.locator('.reading').evaluate(e=>e.scrollWidth>e.clientWidth && e.scrollHeight>e.clientHeight))
    }
    await choose('Compress')
    await page.waitForSelector('#converting:not(:empty)')
    assert.match(await page.getAttribute('#download','download'),/\.pdf$/)
    await page.click('[aria-label="Next page"]')
    await page.waitForSelector('canvas[aria-label="PDF page 2 of 2"]')
    await page.setViewportSize({width:375,height:700})
    await choose('Page as PNG')
    const png=await output('-page-2.png')
    assert.equal((await sharp(png).metadata()).format,'png')
    await choose('Extract Pages')
    await page.fill('#pageRange input','9-13')
    await page.keyboard.press('Enter')
    await page.waitForSelector('#rangeError:not(:empty)')
    await page.fill('#pageRange input','2')
    await page.keyboard.press('Enter')
    assert.equal((await PDFDocument.load(await output('-selection.pdf'))).getPageCount(),1)
    await choose('Split to ZIP')
    const parts=new ZipReader(new Uint8ArrayReader(await output('-pages.zip')),{useWebWorkers:false})
    const pdfs=await parts.getEntries()
    assert.deepEqual(pdfs.map(p=>p.filename),['Page 1.pdf','Page 2.pdf'])
    for(const item of pdfs)assert.equal((await PDFDocument.load(await item.getData(new Uint8ArrayWriter()))).getPageCount(),1)
    await parts.close()
    await choose('Export Text')
    assert.match(String(await output('-text.txt')),/First[\s\S]+Second/)
    await choose('Original')
    assert.deepEqual(await output('pages.pdf'),bytes)
    await page.keyboard.press('Escape')
    await home()
    await page.setViewportSize({width:375,height:700})
    const md='# Shooting notes\n\nA **close-up** in the rain.\n\n- [x] Camera\n- [ ] Microphone\n\n> Wait for dusk.\n\n| Lens | Shots |\n| --- | ---: |\n| 35mm | 2 |\n\n```js\nconst take = 1\n```\n\n![pixel](https://tracking.invalid/a.png) [safe](https://example.org/) [bad](javascript:alert(1))\n\n<img src="https://tracking.invalid/" onerror="alert(1)">'
    await open('shoot.md',md,'.prose')
    assert.equal(await page.innerText('.prose h1'),'Shooting notes')
    assert.equal(await page.innerText('.prose strong'),'close-up')
    assert.equal(await page.locator('.prose a').count(),1)
    assert.equal(await page.locator('.prose img,.prose script').count(),0)
    assert.equal(await page.locator('.prose input:checked').count(),1)
    await page.click('.expand')
    await fit()
    await page.click('.sourceToggle')
    assert.equal(await page.textContent('.sourceText'),md)
    await page.click('.sourceToggle')
    assert.equal(await page.innerText('.prose td:first-child'),'35mm')
    await page.evaluate(()=>window.print=()=>{
      window.printed=document.querySelector('.printPreview h1').textContent
      window.dispatchEvent(new Event('afterprint'))
    })
    await choose('Print / Save PDF')
    await page.waitForFunction(()=>window.printed==='Shooting notes')
    assert.equal(await page.locator('.printPreview').count(),0)
    await page.keyboard.press('Escape')
    await home()
    await open('shoot.csv','Camera,Note\r\nA,"one, two"\r\nB,"a\n""b"""','.sheet')
    assert.equal(await page.textContent('.sheet tr:last-child td:last-child'),'a\n"b"')
    await home()
    await open('data.json','{"id":9007199254740993123,"active":true}','pre.json')
    assert.match(await page.textContent('.json'),/\n  "id": 9007199254740993123/)
    await home()
    const docx=await archive({'word/document.xml':'<w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>Hello Kitty</w:t></w:r></w:p></w:body></w:document>'})
    await open('notes.docx',docx,'.prose')
    assert.equal(await page.innerText('.prose'),'Hello Kitty')
    await choose('Preview Text')
    assert.equal(String(await output('-text.txt')),'Hello Kitty')
    await home()
    const pptx=await archive({
      'ppt/presentation.xml':'<presentation xmlns:r="urn:r"><sldId r:id="s"/></presentation>',
      'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="s" Target="slides/slide1.xml"/></Relationships>',
      'ppt/slides/slide1.xml':'<slide><p><t>Our storyboard</t></p></slide>',
    })
    await open('story.pptx',pptx,'.prose')
    assert.equal(await page.innerText('.prose p'),'Our storyboard')
    await home()
    const xlsx=await archive({
      'xl/workbook.xml':'<workbook xmlns:r="urn:r"><sheet r:id="s" name="Metrics"/></workbook>',
      'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="s" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
      'xl/sharedStrings.xml':'<sst><si><t>Views</t></si></sst>',
      'xl/worksheets/sheet1.xml':'<worksheet><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>36</v></c></row></worksheet>',
    })
    await open('metrics.xlsx',xlsx,'.sheet')
    assert.deepEqual(await page.locator('.sheet td').allTextContents(),['Views','','36'])
    await home()
    await open('broken.docx',await archive({'word/document.xml':'<!DOCTYPE doc><doc/>'}),'.details')
    await home()
    for(const [width,height] of [[100,1200],[1200,96],[44,44]]){
      const photo=await sharp({create:{width,height,channels:4,background:'#f785cf88'}}).png().toBuffer()
      await open('sample.png',photo,'img')
      await page.waitForFunction(()=>document.querySelector('#media img')?.naturalWidth)
      const dims=await page.locator('#media img').evaluate(img=>{
        const frame=img.parentElement
        const {width,height}=img.getBoundingClientRect()
        return {width,height,dark:getComputedStyle(frame).backgroundColor,fit:width<=frame.clientWidth+1 && height<=frame.clientHeight+1}
      })
      assert(dims.fit && Math.abs(dims.width/dims.height-width/height)<.02)
      assert.equal(dims.dark,'rgb(20, 19, 27)')
      await home()
    }
    const photo=await sharp({create:{width:600,height:450,channels:4,background:'#ff2b6a88'}}).png({compressionLevel:0}).toBuffer()
    await open('transparent.png',photo,'img')
    await choose('Compress')
    const compact=await output('-compressed.webp')
    assert(compact.length<photo.length)
    assert((await sharp(compact).metadata()).hasAlpha)
    await choose('Original')
    assert.deepEqual(await output('transparent.png'),photo)
    await home()
    // Safari can display WebP but return a PNG when asked to encode one.
    // Simulate that behavior without changing image decoding or ZIP support.
    await page.evaluate(()=>{
      const canvas=HTMLCanvasElement.prototype
      const native=canvas.toBlob
      canvas.toBlob=function(cb,type,q){native.call(this,cb,type==='image/webp'?'image/png':type,q)}
      window.restoreEncoder=()=>{canvas.toBlob=native}
    })
    await open('alpha.png',photo,'img','image/png')
    await choose('Compress')
    const fallbackPng=await output('-compressed.png')
    assert(fallbackPng.length<photo.length)
    assert((await sharp(fallbackPng).metadata()).hasAlpha)
    await choose('Create ZIP')
    assert.equal((await output('alpha.png.zip')).toString('ascii',0,2),'PK')
    await home()
    await page.evaluate(()=>window.restoreEncoder())
    const gif=await readFile('public/art/kittykit.gif')
    await open('kitten.gif',gif,'img','image/gif')
    await choose('Compress')
    await page.waitForSelector('#converting:not(:empty)')
    assert.match(await page.innerText('#converting'),/frames/)
    assert.deepEqual(await output('kitten.gif'),gif)
    await home()
    const data=Buffer.alloc(1024*1024,84)
    await open('design.psd',data,'.details')
    const original=await page.getAttribute('#download','href')
    await page.evaluate(()=>{const b=document.querySelector('#compressFile');b.click();b.click()})
    assert.equal(await page.innerText('#compressFile'),'Create ZIP')
    await page.click('#compressFile')
    await page.waitForSelector('#downloadZip[href]')
    const pending=page.waitForEvent('download')
    await page.click('#downloadZip')
    const result=await pending
    assert.equal(result.suggestedFilename(),'design.psd.zip')
    const compressed=await readFile(await result.path())
    assert(compressed.length<data.length)
    const zip=new ZipReader(new Uint8ArrayReader(compressed),{useWebWorkers:false})
    const [entry]=await zip.getEntries()
    assert.equal(entry.filename,'design.psd')
    assert.deepEqual(Buffer.from(await entry.getData(new Uint8ArrayWriter())),data)
    await zip.close()
    assert.equal(await page.getAttribute('#download','href'),original)
    await home()
    await open('tiny.bin',[0,1,2,3],'.details')
    await page.click('#compressFile')
    await page.waitForSelector('#converting:not(:empty)')
    assert.match(await page.innerText('#converting'),/Original inside/)
    assert.equal(await page.isVisible('#downloadZip'),true)
    await page.click('footer [data-page=about]:visible')
    await page.click('.storyHead .brand')
    await page.waitForSelector('#entry form')
    assert.equal(new URL(page.url()).pathname,'/')
    assert.deepEqual(errors,[])
    console.log('Passed expanded readers, PDF extraction, split ZIP, PNG, text, Markdown safety, print handoff, CSV, JSON, Office, alpha compression, ZIP round trip, cancellation and home.')
  }finally{await page.close()}
}
