import verified from './verified-sources.json'

const names:Record<string,string>={
  Mastodon:'Mastodon.social',PeerTube:'PeerTube.fr',Twitch:'Twitch clips',Pinterest:'Pinterest Pins',
}

// Share the routing manifest with the engine. Keep lookup internals out of the picker.
function sourceList(){
  const box=document.createElement('dialog')
  box.id='siteList'
  box.setAttribute('aria-labelledby','sitesTitle')
  box.innerHTML=`
    <div class="sitesTop"><h3 id="sitesTitle">Sources</h3>
      <button type="button" aria-label="Close sources" autofocus>
        <svg width="18" height="18" aria-hidden="true" viewBox="0 0 20 20"><path d="M4 4l12 12M16 4L4 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    </div>
    <ul class="verifiedSources"></ul>`
  const list=box.querySelector('ul')!
  const entry=document.getElementById('entry')!
  function add(platform:string,sample?:string){
    const row=document.createElement('li')
    row.textContent=names[platform]||platform
    if(sample){
      const play=document.createElement('button')
      play.type='button'
      play.title='Try '+platform+' sample'
      play.setAttribute('aria-label',play.title)
      play.onclick=()=>{
        box.close()
        const input=entry.querySelector('input')!
        input.dataset.entry='sample'
        input.value=sample
        input.form!.requestSubmit()
      }
      row.append(play)
    }
    list.append(row)
  }
  const entries=verified
  for(const item of entries.filter(row=>row.samples.length))add(item.platform,item.samples[0].url)
  for(const item of entries.filter(row=>!row.samples.length))add(item.platform)
  document.body.append(box)
  box.querySelector('button')!.onclick=()=>box.close()
  return ()=>{
    for(const button of list.querySelectorAll('button'))button.hidden=entry.hidden
    box.showModal()
    list.scrollTop=0
  }
}

export function setupDirectory(){
  const browse=document.createElement('button')
  browse.type='button'
  browse.id='sources'
  browse.innerHTML='<svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m10 2 8 4-8 4-8-4zM2 10l8 4 8-4M2 14l8 4 8-4"/></svg>Sources'
  browse.setAttribute('aria-haspopup','dialog')
  browse.setAttribute('aria-controls','siteList')
  browse.onclick=sourceList()
  document.querySelector('footer nav')!.prepend(browse)
}
