import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm,readdir,realpath,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {analyticsAllowed,countSaved} from '../dist/local/count.js'
import {activityFormats,activityKey,channels} from '../dist/local/catalog.js'
import {destination,knownSources} from '../dist/local/media.js'
import {fileActions} from '../dist/local/tools.js'

const item={host:'author.files.example.co.uk',suffix:'mp3',originalFormat:'mp4',source:'Direct'}
test('database rules match the engine catalog and activity allowlists',async()=>{
  const {rules:{leaderboard:rules}}=JSON.parse(await readFile(new URL('../../database.rules.json',import.meta.url),'utf8'))
  const check=rules.activity.$action.$via.$format['.write']
  assert(check.includes('('+channels.join('|')+')'))
  assert(check.includes('('+activityFormats.join('|')+')'))
  const allowed=rules.sources.$key['.write'].split('/^(')[1].split(')$/')[0].split('|')
  for(const source of knownSources)if(source!=='Cobalt')assert(allowed.includes(source),source)
  assert.equal(activityKey('shares','../../private','clip.png'),'activity/shares/unknown/other')
  assert.equal(activityKey('downloads','mcp','JPEG'),'activity/downloads/mcp/jpg')
})
test('CLI reports the registered domain, entry and formats. Ambiguous responses are never retried',async()=>{
  let attempts=0
  const ok=await countSaved(item,async(url,options)=>{
    attempts++
    assert.equal(options.credentials,'omit')
    assert.equal(options.redirect,'error')
    const body=JSON.parse(options.body)
    assert.equal(url,'https://kittykit.app/count')
    assert.equal(options.method,'POST')
    const {id,burst,minute,...event}=body
    assert.equal(id.length,36)
    assert.equal(burst.length,36)
    assert(Number.isInteger(minute))
    assert.deepEqual(event,{kind:'link',domain:'example.co.uk',source:'Direct',channel:'cli',format:'mp4',savedAs:'mp3'})
    assert(!JSON.stringify([url,body]).includes('author'))
    return new Response(null,{status:204})
  },'cli')
  assert.equal(ok,true)
  assert.equal(attempts,1)
  assert.equal(await countSaved(item,async()=>{attempts++;throw Error('lost response')}),false)
  assert.equal(attempts,2)
  assert.equal(await countSaved({...item,source:'unexpected'},async()=>{attempts++}),false)
  assert.equal(attempts,2)
})
test('counter opt-outs and credential filters work independently of browser preferences',()=>{
  for(const env of [{KITTYKIT_ANALYTICS:'off'},{DO_NOT_TRACK:'1'},{KITTYKIT_TEST_FIXTURES:'1'}]){
    assert.equal(analyticsAllowed(env),false)
  }
  assert.equal(analyticsAllowed({}),true)
  for(const key of ['authkey','resourcekey','private','token','X-Amz-Signature']){
    assert.equal(destination('https://example.org/file.mp4?'+key+'=secret'),undefined)
  }
})
test('a failed counter, disabled analytics, canceled job and conversion never cause repeat writes',async t=>{
  const folder=await realpath(await mkdtemp(join(tmpdir(),'kittykit-count-')))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  let calls=0
  const count=async()=>{calls++;throw Error('offline')}
  const job=async path=>{await writeFile(path,'example');return item}
  const signal=new AbortController().signal
  const run=(analytics,action=job,s=signal)=>fileActions(folder,{analytics,count}).run(action,s,'failed')
  const saved=await run(true)
  assert.equal(saved.structuredContent.counted,false)
  assert.equal((await run(false)).structuredContent.counted,undefined)
  assert.equal((await run(true,async path=>{await job(path);return 'txt'})).structuredContent.counted,undefined)
  assert((await run(true,job,AbortSignal.abort())).isError)
  assert((await run(true,async()=>{throw Error()})).isError)
  assert.equal(calls,1)
  assert.equal((await readdir(folder)).length,3)
})
