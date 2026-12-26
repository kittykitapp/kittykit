import {activity,stamps,type Stamp} from './activity'
import {track} from './analytics'
import {boardEnabled,readBoard,type Board,type Row} from './leaderboard'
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

const palette=['#d5ff49','#ff80c9','#a9adff','#73e4d9','#ffbc86','#87caff']
const sum=(rows:Row[])=>rows.reduce((n,r)=>n+r.value,0)
const icons:Record<string,string>={
  'instagram.com':'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r=".6"/>',
  'tiktok.com':'<path stroke-width="3.4" d="M14 4v12a4.5 4.5 0 1 1-5-4.5M14 4q1 5 6 5"/>',
  'youtube.com':'<rect x="2" y="5" width="20" height="14" rx="4"/><path fill="currentColor" d="m10 9 5 3-5 3z"/>',
  'x.com':'<path d="M3 3h5l13 18h-5zM4 21l7-8m3-3 6-7"/>',
  'bsky.app':'<path fill="currentColor" stroke="none" d="M12 11C9 5 2 0 2 5q0 9 6 8c-10 1 0 13 4 4 4 9 14-3 4-4q6 1 6-8c0-5-7 0-10 6"/>',
  'linkedin.com':'<path d="M5 9v11M5 4v.5M11 20V9m0 5c0-6 8-6 8 0v6" stroke-width="3"/>',
}
icons['youtu.be']=icons['youtube.com']
icons['twitter.com']=icons['x.com']
function mark(label:string){
  label=label.toLowerCase()
  return icons[label]?`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[label]}</svg>`:label[0].toUpperCase()
}
function stampPanel(){
  const {earned}=activity()
  const ids=Object.keys(stamps) as Stamp[]
  return `<div class="boardTitle"><h3 id="stampTitle">Kitty Stamps</h3>
    <div class="stampProgress" aria-hidden="true">${ids.map((_,i)=>`<i class="${i<earned.length?'lit':''}"></i>`).join('')}</div></div>
    <ul class="stamps">${ids.map(id=>badge(id,earned.includes(id))).join('')}</ul>`
}
export function setupDashboard(){
  const style=document.createElement('style')
  style.textContent=styles
  document.head.append(style)
  const notice=document.createElement('div')
  notice.id='stampNotice'
  notice.setAttribute('role','status')
  document.body.append(notice)
  const total=document.getElementById('total')!
  const album=document.createElement('dialog')
  album.className='stampAlbum'
  album.setAttribute('aria-labelledby','stampTitle')
  document.body.append(album)
  total.onclick=()=>{
    track('counter_tap')
    total.classList.remove('newStamp')
    total.title='Your links eaten · Kitty Stamps'
    album.innerHTML=stampPanel()+'<button>Done</button>'
    album.querySelector('button')!.onclick=()=>album.close()
    album.showModal()
  }
  const browse=document.createElement('a')
  browse.id='stats'
  browse.href='#analytics'
  browse.innerHTML='<svg width="17" height="17" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 16V9m6 7V4m6 12v-5"/></svg>Analytics'
  document.querySelector('footer nav')!.prepend(browse)
}

function leaders(rows:Row[]){
  let rank=0
  const items=rows.map(({label,value},i)=>{
    if(i===0 || rows[i-1].value!==value)rank=i+1
    return `<li style="--tone:${palette[Math.min(i,5)]}"><span class="place">${rank}</span>
      <span class="emblem" aria-hidden="true">${mark(label)}</span><b>${label}</b>
      <span class="rail"><i style="width:${value/rows[0].value*100}%"></i></span><strong>${num(value)}</strong></li>`
  })
  return `<ol class="ranks">${items.slice(0,6).join('')}</ol>`+
    (items.length>6?`<details class="moreRows"><summary><span>Show all ${items.length}</span><span>Show less</span></summary><ol class="ranks">${items.slice(6).join('')}</ol></details>`:'')
}

function ring(rows:Row[],noun:string){
  const total=sum(rows)
  let offset=0
  const slices=rows.slice(0,5)
  if(rows.length>5)slices.push({label:'Remaining',value:sum(rows.slice(5))})
  const arcs=slices.map(({value},i)=>{
    const angle=value/total*100
    const gap=slices.length===1?0:Math.min(.9,angle*.1)
    const arc=`<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="${palette[i]}" stroke-width="13"
        stroke-dasharray="${angle-gap} 100" stroke-dashoffset="-${offset}"/>`
    offset+=angle
    return arc
  }).join('')
  const title=rows.length===50?'Top 50 total':'Global total'
  return `<div class="mix"><h3>${title}</h3>
    <div class="orbit"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="49" fill="none" stroke="#443d53" stroke-width="13"/>${arcs}</svg>
    <div><strong>${num(total)}</strong>${noun}${total===1?'':'s'} opened</div></div></div>`
}

function boardView(rows:Row[],board:Board){
  const links=board==='domains'
  const empty=`<div class="noLeaders"><img alt="" src="art/pad.svg">
    <h3>First place is open</h3><p class="fine">${links?'The first link Kitty opens puts its domain here.':'Open a file with + to put its format here.'}</p>
    <a class="bright" href="./" data-return>${links?'Paste a link':'Go to KittyKit'} ↗</a></div>`
  return `<div class="twin"><section>
    ${rows.length?`<div class="rankLabels"><span>${links?'Domain':'File format'}</span><span>Opens</span></div>${leaders(rows)}`:empty}
    </section>${ring(rows,links?'link':'file')}</div>`
}

// The optional private build step delivers a separate, dated GA4 snapshot.
function snapshot(){
  const payload=document.getElementById('publicTotals')?.textContent
  if(!payload)return ''
  const report=JSON.parse(payload)
  const names=new Intl.DisplayNames(undefined,{type:'region'})
  const countries=report.countries.map(({code,value}:{code:string,value:number})=>
    `<li>${names.of(code)} <b>${num(value)}</b></li>`).join('')
  return `<section class="audience"><h2>Visitors worldwide</h2>
    <p class="fine">${num(report.users)} active visitors · ${report.startDate} – ${report.endDate}</p><ul>${countries}</ul></section>`
}
export function mountDashboard(article:HTMLElement,signal:AbortSignal){
  article.innerHTML=`<div class="insights"><div class="reportHead"><h1>Analytics</h1><div class="reportKitty" aria-hidden="true"></div></div>
    <div class="reportPanel"><div class="statsContent">
    <div class="boardTitle"><h2>Global leaderboard</h2>
      <div class="switch" role="group" aria-label="Leaderboard">
        <button data-board="domains" aria-pressed="true">Domains</button>
        <button data-board="files" aria-pressed="false">Local files</button>
      </div></div>
    <div class="ranking" aria-live="polite"></div>${snapshot()}</div></div></div>`
  article.querySelector('.reportKitty')!.append(document.querySelector('.perch .fur')!.cloneNode())
  const content=article.querySelector<HTMLElement>('.ranking')!
  let board:Board='domains'
  let request:AbortController|undefined
  let timer:number|undefined
  let previous=''
  function stop(){
    request?.abort()
    window.clearTimeout(timer)
  }
  async function update(){
    stop()
    if(!boardEnabled){
      content.innerHTML='<p class="fine">This copy of KittyKit isn’t connected to the global leaderboard.</p>'
      return
    }
    if(document.hidden || signal.aborted)return
    const job=request=new AbortController()
    if(!previous)content.innerHTML='<p class="fine loadingRanks">Counting paws…</p>'
    try{
      const rows=await readBoard(board,job.signal)
      if(job.signal.aborted)return
      const data=JSON.stringify(rows)
      if(data!==previous){
        const expanded=content.querySelector('details')?.open
        const focused=content.querySelector('summary:focus')
        content.innerHTML=boardView(rows,board)
        const more=content.querySelector('details')
        if(more && expanded)more.open=true
        if(focused)more?.querySelector('summary')?.focus({preventScroll:true})
        previous=data
      }
      content.querySelector('.stale')?.remove()
    }catch{
      if(job.signal.aborted)return
      if(!previous)content.replaceChildren()
      if(!content.querySelector('.stale'))content.insertAdjacentHTML('beforeend',
        `<div class="stale fine">${previous?'Showing the last counts.':'Kitty couldn’t reach the leaderboard.'} <button>Try again</button></div>`)
    }
    timer=window.setTimeout(update,30000)
  }
  const buttons=article.querySelectorAll<HTMLButtonElement>('[data-board]')
  function select(next:Board){
    board=next
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.board===board))
    previous=''
    track('dashboard_view',{section:board})
    void update()
  }
  for(const button of buttons)button.onclick=()=>{if(button.dataset.board!==board)select(button.dataset.board as Board)}
  content.onclick=e=>{if((e.target as Element).closest('.stale button'))void update()}
  document.addEventListener('visibilitychange',update,{signal})
  window.addEventListener('online',update,{signal})
  signal.addEventListener('abort',stop,{once:true})
  // The first navigation may precede analytics setup on a direct page load.
  queueMicrotask(()=>{
    if(signal.aborted)return
    track('dashboard_open')
    select('domains')
  })
}
