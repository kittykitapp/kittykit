// Exercise the actual local MCP, web bundle, app source selection, and disk
// writes. All public hosts and the leaderboard are replaced with fixtures.
import assert from 'node:assert/strict'
import {mkdtemp,readFile,readdir,rm,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/client'
import {InMemoryTransport} from '@modelcontextprotocol/server'
import createCore from '@ffmpeg/core'
import {createServer} from '../dist/server.js'
import {addFileTools} from '../dist/local/tools.js'
import {platforms} from '../dist/local/media.js'
import {socialPost} from '../dist/local/catalog.js'
import {countSaved} from '../dist/local/count.js'
import {counterPatch} from '../dist/counters.js'

if(process.env.GITHUB_ACTIONS==='true')process.env.KITTYKIT_TEST_FIXTURES='1'
globalThis.self={location:{href:import.meta.url}}
const core=await createCore({wasmBinary:await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))})
core.exec('-v','error','-f','lavfi','-i','color=purple:s=180x320:r=12','-f','lavfi','-i','anullsrc=r=44100:cl=stereo',
  '-t','1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','movie.mp4')
assert.equal(core.ret,0)
const mp4=Buffer.from(core.FS.readFile('movie.mp4'))
const png=await readFile(new URL('../../public/art/icon-192.png',import.meta.url))
const id='1234567890123456789'
const examples={
  YouTube:'https://youtu.be/Abc12345678',
  Instagram:'https://www.instagram.com/reel/Abc12345678/?igsh=testSecret123',
  TikTok:'https://www.tiktok.com/@example/video/'+id,
  Dailymotion:'https://www.dailymotion.com/video/x12345',
  Facebook:'https://www.facebook.com/watch/?v='+id,
  Twitch:'https://clips.twitch.tv/SomeExampleClip',
  Pinterest:'https://www.pinterest.com/pin/'+id+'/',
  Reddit:'https://www.reddit.com/r/example/comments/abc123/',
  X:'https://x.com/example/status/'+id,
  PeerTube:'https://peertube.fr/w/1234567890123456789012',
  Bluesky:'https://bsky.app/profile/example.org/post/abcdefghijklm',
  LinkedIn:'https://www.linkedin.com/feed/update/urn:li:activity:'+id+'/',
  Mastodon:'https://mastodon.social/@example/'+id,
  'Wikimedia Commons':'https://commons.wikimedia.org/wiki/File:Example.webm',
}
// New web platforms need a real file delivery test before release.
assert.deepEqual(Object.keys(examples).sort(),[...platforms].sort())
const ffx='https://crrvvh33-hteeg.hf.space'
const delivered={
  Instagram:'https://scontent-iad6-1.cdninstagram.com/o1/v/preview.mp4',
  Reddit:ffx+'/s?t=one&sig=two', X:ffx+'/s?t=example&sig=two',
  Twitch:'https://d1ndex63qxojbr.cloudfront.net/nauth/00000000-0000-0000-0000-000000000000/landscape/h264/720/index.mp4?sig=one&token=two',
  LinkedIn:'https://dms.licdn.com/playlist/vid/demo?t=abc',
  Mastodon:'https://files.mastodon.social/media_attachments/files/000/000/000/000/000/000/original/abc.mp4',
  Bluesky:'https://example.host.bsky.network/xrpc/com.atproto.sync.getBlob?did=did:plc:'+'a'.repeat(24)+'&cid=b'+'a'.repeat(36),
  'Wikimedia Commons':'https://upload.wikimedia.org/wikipedia/commons/a/ab/Example.webm',
  PeerTube:'https://peertube.fr/static/web-videos/example.mp4',
}
let post,scenario='success',calls=[],writes=[]
const folder=await realpath(await mkdtemp(join(tmpdir(),'kittykit-platforms-')))
const transport=async({url,body})=>{
  calls.push([url,body])
  const u=new URL(url)
  const reply=(data,type='video/mp4')=>({url,status:200,headers:{'content-type':type,'content-length':String(data.length)},
    data:(async function*(){yield data.subarray(0,150);yield data.subarray(150)})()})
  const json=data=>reply(Buffer.from(JSON.stringify(data)),'application/json')
  if(scenario==='failed')throw Error()
  const file=delivered[post.platform]
  if(file && url===file)return reply(mp4)
  if(u.hostname==='api.dailymotion.com')return json({id:post.id,private:false,published:true,password_protected:false,media_type:'video',duration:1})
  if(u.hostname==='dowdstagram.com')return json({success:true,id:post.id,type:'p',instagramUrl:'https://www.instagram.com/p/'+post.id+'/',media:[{type:'video',url:file}]})
  if(u.origin===ffx && post.platform==='YouTube'){
    if(u.pathname==='/s')return reply(Buffer.from('<html>Unavailable</html>'),'text/html')
    return json({ok:true,type:'video',links:[{kind:'video',url:ffx+'/s?t=bad&sig=bad'}]})
  }
  if(u.origin===ffx && file && post.platform!=='Instagram')return json({ok:true,type:'video',links:[{kind:'video',url:file}]})
  if(u.hostname==='peertube.fr')return json({shortUUID:post.id,isLocal:true,privacy:{id:1},state:{id:1},isLive:false,downloadEnabled:true,
    files:[{fileUrl:file,hasVideo:true,hasAudio:true,width:180,size:mp4.length}],streamingPlaylists:[]})
  if(u.hostname==='save.brianrianrehan.com' && !file){
    const photos=post.platform==='Pinterest'
    if(u.pathname==='/api/v1/info')return json({success:true,data:photos?{id:post.id,downloadEngine:'gallery-dl',uploader:'Pinterest',galleryImageCount:2,galleryFileCount:2,galleryHasAudio:false,formats:[{formatId:'gallery-zip',ext:'zip'}]}:{id:post.id,formats:[{ext:'mp4',hasVideo:true,hasAudio:true}]}})
    if(u.pathname==='/api/v1/download'){
      if(photos && JSON.parse(body).galleryPhotoSelection[0]!==1)throw Error()
      return photos?reply(png,'image/png'):reply(mp4)
    }
  }
  throw Error('Missing mock')
}
// Drive the same validation and atomic updates as the live Worker without
// sending test deliveries to Cloudflare or Firebase.
const count=delivery=>countSaved(delivery,async(url,options)=>{
  assert.equal(url,'https://kittykit.app/count')
  assert.equal(options.method,'POST')
  const event=JSON.parse(options.body)
  assert(!JSON.stringify(event).includes(post.id))
  const patch=counterPatch(event,true,Date.now())
  assert.ok(patch,'Worker rejected the save event for '+post.platform)
  const guard='counterGuard/m'+event.minute+'/'
  assert.equal(patch[guard+'events/'+event.id],true)
  assert.deepEqual(patch[guard+'bursts/'+event.burst],{'.sv':{increment:1}})
  const leaderboard=Object.entries(patch).filter(([key])=>key.startsWith('leaderboard/'))
  writes.push(Object.fromEntries(leaderboard.map(([key,value])=>[key.slice('leaderboard/'.length),value])))
  return new Response(null,{status:204})
})
const client=new Client({name:'kittykit-test',version:'1.0.0'})
const server=createServer()
const [a,b]=InMemoryTransport.createLinkedPair()
try{
  addFileTools(server,folder,{transport,count})
  await server.connect(a)
  await client.connect(b)
  const call=async(platform,extra={})=>{
    const url=examples[platform]
    post=socialPost(new URL(url))
    assert.equal(post?.platform,platform)
    calls=[]
    const result=await client.callTool({name:'download_file',arguments:{url,...extra}})
    assert(!JSON.stringify(calls).includes('testSecret123'))
    return result
  }
  for(const platform of platforms){
    const previous=writes.length
    const result=await call(platform,platform==='Pinterest'?{item:2}:{})
    assert(!result.isError,platform+' failed via '+calls.map(([url])=>new URL(url).host).join(', '))
    const {file,source}=result.structuredContent
    const data=await readFile(join(folder,file))
    assert.deepEqual(data,platform==='Pinterest'?png:mp4)
    assert.equal(writes.length,previous+1)
    const row=writes.at(-1)
    assert.deepEqual(row.total,{'.sv':{increment:1}})
    assert.deepEqual(row['sources/'+source],row.total)
    const ext=platform==='Pinterest'?'png':'mp4'
    assert.deepEqual(row['activity/links/local_mcp/'+ext],row.total)
    assert.deepEqual(row['activity/downloads/local_mcp/'+ext],row.total)
    assert.equal(Object.keys(row).length,7)
    assert(!JSON.stringify(row).includes(post.id))
    console.log(platform,'via',source,'verified',data.length,'bytes and one increment')
  }
  const audio=await call('Instagram',{format:'mp3'})
  assert.match(audio.structuredContent?.file??'',/\.mp3$/)
  assert.equal(writes.length,platforms.length+1)
  const audioRow=writes.at(-1)
  assert.deepEqual(audioRow['activity/downloads/local_mcp/mp3'],audioRow.total)
  assert.deepEqual(audioRow['activity/links/local_mcp/mp4'],audioRow.total)
  const files=await readdir(folder)
  scenario='failed'
  assert.ok((await call('Instagram')).isError)
  assert.equal(writes.length,platforms.length+1)
  assert.deepEqual(await readdir(folder),files)
  console.log('MP3 export and failed-request isolation passed')
}finally{
  await client.close()
  await server.close()
  await rm(folder,{recursive:true,force:true})
}
