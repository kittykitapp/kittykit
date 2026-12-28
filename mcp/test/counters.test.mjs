import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import worker from '../dist/worker.js'
import {counterPatch} from '../dist/counters.js'

const origin='https://kittykit.app'
const live=()=>({kind:'view',minute:Math.floor(Date.now()/60000),burst:randomUUID(),id:randomUUID()})
const request=(body,headers={Origin:origin})=>new Request(origin+'/count',{
  method:'POST', headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),
})
test('the counter route never grants arbitrary paths, counts, timestamps or cross-origin mutations',async()=>{
  const now=Date.now()
  const event=live()
  const link={...event,kind:'link',domain:'example.com',channel:'paste',format:'mp4',source:'Direct'}
  for(const bad of [
    {...event,amount:10},{...event,minute:event.minute-3},{...event,minute:event.minute+3},
    {...link,source:'other'},{...link,savedAs:'mp4'},{...link,channel:'local_mcp'},
    {...link,domain:'private.example.com'},{...link,domain:'127.0.0.1'},
    {...link,domain:'example.com/private'},{...link,format:'../../total'},
    {...event,kind:'file',format:'recording.mov'},{...event,burst:'abc'},
    {total:1},{'traffic/links':5},null,
  ]) assert.equal(counterPatch(bad,false,now),undefined)
  assert.equal(counterPatch(link,true,now),undefined)
  const valid=counterPatch(link,false,now)
  assert.deepEqual(valid['leaderboard/total'],{'.sv':{increment:1}})
  assert.deepEqual(valid['leaderboard/domains/example_com'],{'.sv':{increment:1}})
  assert.deepEqual(valid['leaderboard/sources/Direct'],{'.sv':{increment:1}})
  assert.equal((await worker.fetch(request(event))).status,503)
  assert.equal((await worker.fetch(request(event,{Origin:'https://example.org'}))).status,403)
  assert.equal((await worker.fetch(request(event,{'Sec-Fetch-Site':'cross-site'}))).status,403)
  assert.equal((await worker.fetch(request(event,{'Content-Type':'text/plain'}))).status,415)
  assert.equal((await worker.fetch(request(event,{Authorization:'Bearer fake'}))).status,400)
  assert.equal((await worker.fetch(request('x'.repeat(1400)))).status,413)
  assert.equal((await worker.fetch(request(event,{}))).status,400)
  assert.equal((await worker.fetch(request({...link,channel:'cli',savedAs:'mp3'},{}))).status,503)
})

test('independent sessions behind one address can report 10,000 distinct download requests',async t=>{
  const env={KITTYKIT_COUNTER:JSON.stringify({refresh:'test',key:'test',uid:'demo'})}
  const ids=new Set()
  let exchanges=0
  t.mock.method(globalThis,'fetch',async(target,options)=>{
    const url=new URL(target)
    if(url.hostname==='securetoken.googleapis.com'){
      exchanges++
      return Response.json({id_token:'test-token',user_id:'demo',expires_in:'3600'})
    }
    assert.equal(url.searchParams.get('auth'),'test-token')
    assert.equal(url.pathname,'/.json')
    assert.equal(options.method,'PATCH')
    const patch=JSON.parse(options.body)
    assert.deepEqual(patch['leaderboard/activity/downloads/paste/mp4'],{'.sv':{increment:1}})
    assert.equal(patch['leaderboard/total'],undefined)
    const key=Object.keys(patch).find(k=>k.includes('/events/'))
    if(ids.has(key))return new Response(null,{status:401})
    ids.add(key)
    return new Response(null,{status:204})
  })
  for(let i=0;i<100;i++){
    const common={...live(),kind:'download',channel:'paste',format:'mp4'}
    for(let j=0;j<100;j++){
      const event={...common,id:randomUUID()}
      const next=()=>worker.fetch(request(event,{Origin:origin,'CF-Connecting-IP':'192.0.2.7'}),env)
      assert.equal((await next()).status,204)
      if(!i&&!j)assert.equal((await next()).status,409)
    }
  }
  assert.equal(ids.size,10000)
  assert.equal(exchanges,1)
})
