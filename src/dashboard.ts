import {activity,dayKey,platforms,stamps,type Stamp,type Platform} from './activity'
import {track} from './analytics'
import routes from './video-routes.json'
import styles from './dashboard.css?inline'

const designs:Record<Stamp,[string,string]>={
  first:['#dbff53','<path fill="#36303d" d="M7 24 6 7l11 8q7-3 14 0L42 7l-1 17c5 24-39 24-34 0Z"/><path stroke="#dbff53" d="m14 24 4 2m16-2-4 2"/><path stroke="#ff98d3" d="M23 30h2"/>'],
  paw:['#ff95d0','<path fill="#f94ba7" d="M24 41Q0 24 8 15q7-8 16 1 9-9 16-1 8 9-16 26Z"/><path d="M15 7l-2-4M33 7l2-4M24 8V3"/>'],
  save:['#acb5ff','<path fill="#fff1be" d="M8 12h32v28H8z"/><path fill="#ff99d6" d="M8 12 12 6h24l4 6Z"/><path d="M24 18v14m-6-6 6 6 6-6"/>'],
  sound:['#79edda','<path d="M6 29v-6q0-17 18-17t18 17v6"/><rect x="5" y="23" width="9" height="15" rx="4" fill="#ff99d6"/><rect x="34" y="23" width="9" height="15" rx="4" fill="#ff99d6"/><path d="M26 31V18l4 3"/><ellipse cx="22" cy="32" rx="4" ry="3" fill="#36303d"/>'],
  multi:['#ffc08b','<circle cx="24" cy="24" r="17" fill="#ffdb6f"/><path d="M7 24h34M24 7q-17 17 0 34 17-17 0-34Z"/><path fill="#fc7ec4" d="m36 3 3 6 6 3-6 3-3 6-3-6-6-3 6-3Z"/>'],
  nine:['#ffe483','<path fill="#ff92cd" d="m24 3 6 13 15 2-11 10 3 15-13-7-13 7 3-15L3 18l15-2Z"/><circle cx="24" cy="22" r="4"/><path d="M28 22q0 9-6 9"/>'],
}
function badge(id:Stamp,unlocked:boolean){
  const [color,path]=designs[id]
  return `<li class="${unlocked?'earned':''}"><div class="stamp" style="--paper:${color}">
    <svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="#292334" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${path}</svg>
    </div><b>${stamps[id][0]}</b><small>${unlocked?'Earned':stamps[id][1]}</small></li>`
}
const num=(n:number)=>n.toLocaleString()
function chart(series:number[]){
  const max=Math.max(1,...series)
  const bars=series.map((value,index)=>{
    const date=dayKey(index+1-series.length)
    const label=new Date(date+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})
    return `<li title="${label} · ${num(value)}" aria-label="${label}, ${num(value)} links">
      <div>${series.length===7 && value?'<b>'+num(value)+'</b>':''}<i style="height:${value/max*78}%"></i></div>
      <span>${series.length===7?new Date(date+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'}):''}</span>
    </li>`
  })
  return `<ol class="week ${series.length===30?'month':''}" aria-label="Links opened each day">${bars.join('')}</ol>`
}
function globalPanel(){
  const payload=document.getElementById('publicTotals')?.textContent
  if(!payload)return ''
  const totals=JSON.parse(payload)
  const regions=new Intl.DisplayNames(['en'],{type:'region'})
  const date=(day:string)=>new Date(day+'T00:00:00Z').toLocaleDateString(undefined,{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})
  const countries=totals.countries.map(({code,value}:{code:string,value:number})=>
    `<li class="statsRow">${regions.of(code)} <b>${num(value)}</b></li>`).join('')
  return `<div class="statsRow"><strong>${num(totals.links)}</strong> links opened</div>
    <p>${date(totals.startDate)} – ${date(totals.endDate)}</p>
    <div class="statsRow">Active users <b>${num(totals.users)}</b></div>
    ${countries?'<h4>Top countries by active users</h4><ul>'+countries+'</ul>':''}
    <small>Based on visits measured by analytics. Updated when we publish a new report.</small>`
}
function activityPanel(period:number){
  const days=activity().days
  const sites:Partial<Record<Platform,number>>={}
  let mp4=0,mp3=0,other=0
  const points=Array.from({length:period},(_,index)=>{
    const day=days.find(d=>d.date===dayKey(index-period+1))
    if(!day)return 0
    mp4+=day.mp4
    mp3+=day.mp3
    other+=day.other
    let count=0
    for(const site of Object.keys(platforms) as Platform[]){
      const n=day.opened[site]||0
      if(n>0){sites[site]=(sites[site]||0)+n;count+=n}
    }
    return count
  })
  const opened=points.reduce((a,b)=>a+b,0)
  const sorted=(Object.keys(sites) as Platform[]).sort((a,b)=>sites[b]!-sites[a]!)
  const summary=sorted.slice(0,4).map(site=>`<li><b>${platforms[site]}</b><span><i style="width:${100*sites[site]!/opened}%"></i></span>${num(sites[site]!)}</li>`).join('')
  return `<div class="statsRow"><div><strong>${num(opened)}</strong> ${opened===1?'link':'links'} eaten</div>
    <div class="period" aria-label="Date range" role="group">${[7,30].map(n=>`<button data-days="${n}" aria-pressed="${period===n}">${n}D</button>`).join('')}</div></div>
    ${chart(points)}
    <div class="statsRow saves"><span>Downloads started</span><span>MP4 <b>${num(mp4)}</b> MP3 <b>${num(mp3)}</b>${other?' Other <b>'+num(other)+'</b>':''}</span></div>
    ${opened?`<h4>Top platforms</h4><ul class="ranks">${summary}</ul>`:
      `<div class="emptyStats">No links in ${period} days.${document.getElementById('entry')!.hidden?'':'<button id="tryClip">Try a sample</button>'}</div>`}`
}
function stampPanel(){
  const {earned}=activity()
  const ids=Object.keys(stamps) as Stamp[]
  return `<div class="statsRow"><div><strong>${earned.length}</strong> of ${ids.length} collected</div>
    <div class="stampProgress" aria-hidden="true">${ids.map((_,i)=>`<i class="${i<earned.length?'lit':''}"></i>`).join('')}</div></div>
    <ul class="stamps">${ids.map(id=>badge(id,earned.includes(id))).join('')}</ul>`
}

export function setupDashboard(){
  const style=document.createElement('style')
  style.textContent=styles
  document.head.append(style)
  const box=document.createElement('dialog')
  box.id='kittyStats'
  box.setAttribute('aria-labelledby','statsTitle')
  box.innerHTML=`<div class="sitesTop"><h3 id="statsTitle">Kitty Stats</h3><small>This device</small>
    <button aria-label="Close stats" autofocus><svg width="18" height="18" aria-hidden="true" viewBox="0 0 20 20"><path d="M4 4l12 12M16 4L4 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>
    <div class="statsNav" role="group" aria-label="Stats section"><button data-panel="activity">Activity</button><button data-panel="stamps">Kitty Stamps</button></div>
    <div class="statsContent"></div>`
  const notice=document.createElement('div')
  notice.id='stampNotice'
  notice.setAttribute('role','status')
  document.body.append(box,notice)
  const content=box.querySelector<HTMLElement>('.statsContent')!
  const total=document.getElementById('total')!
  const browse=document.createElement('button')
  browse.id='stats'
  browse.innerHTML='<svg width="17" height="17" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 16V9m6 7V4m6 12v-5"/></svg>Stats'
  document.querySelector('footer nav')!.prepend(browse)
  const global=globalPanel()
  if(global)box.querySelector('.statsNav')!.insertAdjacentHTML('beforeend','<button data-panel="traffic">Global</button>')
  let period=7
  let section='activity'
  function show(){
    if(section==='stamps'){
      total.classList.remove('newStamp')
      total.title='Links opened on this device'
    }
    for(const tab of box.querySelectorAll<HTMLButtonElement>('[data-panel]')){
      tab.setAttribute('aria-pressed',String(section===tab.dataset.panel))
    }
    box.querySelector('.sitesTop small')!.textContent=section==='traffic'?'kittykit.app':'This device'
    content.innerHTML=section==='traffic'?global:section==='activity'?activityPanel(period):stampPanel()
    content.scrollTop=0
    track('dashboard_view',{section,period:section==='activity'?period+'d':undefined})
  }
  for(const trigger of [total,browse]){
    trigger.setAttribute('aria-haspopup','dialog')
    trigger.setAttribute('aria-controls',box.id)
    trigger.onclick=()=>{
      if(trigger===total)track('counter_tap')
      else track('footer_open',{section:'stats'})
      track('dashboard_open')
      section=trigger===total && total.classList.contains('newStamp')?'stamps':'activity'
      show()
      box.showModal()
    }
  }
  box.querySelector('button')!.onclick=()=>box.close()
  box.addEventListener('click',event=>{
    const b=(event.target as Element).closest('button')
    if(!b)return
    if(b.dataset.panel){section=b.dataset.panel;show()}
    if(b.dataset.days){
      period=Number(b.dataset.days)
      show()
      content.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true})
    }
    if(b.id==='tryClip'){
      const input=document.querySelector<HTMLInputElement>('#entry form input')!
      if(document.getElementById('entry')!.hidden)return
      box.close()
      track('sample_tap')
      input.dataset.entry='sample'
      input.value=routes.find(r=>r.platform==='Wikimedia Commons')!.samples[0].url
      input.form!.requestSubmit()
    }
  })
}
