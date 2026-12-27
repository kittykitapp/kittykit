import {track} from './analytics'
import {boardEnabled,watchBoard,type DomainStats,type Row,type Board} from './leaderboard'
import styles from './dashboard.css?inline'
import {mountTraffic} from './traffic-chart'
import {historyStart} from './periods'

const num=(n:number)=>n.toLocaleString()
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1})

const palette=['#d5ff49','#ff80c9','#a9adff','#73e4d9','#ffbc86','#87caff']
const sum=(rows:Row[])=>rows.reduce((n,r)=>n+r.value,0)
const icons:Record<string,string>={
  instagram:'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r=".6"/>',
  tiktok:'<path stroke-width="3.4" d="M14 4v12a4.5 4.5 0 1 1-5-4.5M14 4q1 5 6 5"/>',
  youtube:'<rect x="2" y="5" width="20" height="14" rx="4"/><path fill="currentColor" d="m10 9 5 3-5 3z"/>',
  x:'<path d="M3 3h5l13 18h-5zM4 21l7-8m3-3 6-7"/>',
  bluesky:'<path fill="currentColor" stroke="none" d="M12 11C9 5 2 0 2 5q0 9 6 8c-10 1 0 13 4 4 4 9 14-3 4-4q6 1 6-8c0-5-7 0-10 6"/>',
  linkedin:'<path d="M5 9v11M5 4v.5M11 20V9m0 5c0-6 8-6 8 0v6" stroke-width="3"/>',
}
function mark(label:string){
  label=label.toLowerCase()
  return icons[label]?`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[label]}</svg>`:label[0].toUpperCase()
}
export function setupDashboard(){
  const style=document.createElement('style')
  style.textContent=styles
  document.head.append(style)
  const total=document.getElementById('total')!
  total.title='View Analytics'
  total.dataset.page='analytics'
  total.removeAttribute('aria-haspopup')
  total.onclick=()=>track('counter_tap')
  const browse=document.createElement('a')
  browse.id='stats'
  browse.href='#analytics'
  browse.innerHTML='<svg width="17" height="17" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 16V9m6 7V4m6 12v-5"/></svg>Analytics'
  document.querySelector('footer nav')!.prepend(browse)
}

function leaders(rows:Row[],sources:boolean,total:number){
  let rank=0
  const items=rows.map(({label,value},i)=>{
    if(i===0 || rows[i-1].value!==value)rank=i+1
    const percent=total?100*value/total:0
    const share=percent<.1?'&lt;0.1':Number(percent.toFixed(1))
    return `<li style="--tone:${palette[Math.min(i,5)]}"><span class="place">${rank}</span>
      <span class="emblem" aria-hidden="true">${mark(label)}</span><b>${label}</b>
      <span class="rail"><i style="width:${value/rows[0].value*100}%"></i></span><strong title="${num(value)}" aria-label="${num(value)} opens">${compact.format(value)}</strong>${sources?`<small class="portion">${share}%</small>`:''}</li>`
  })
  return `<ol class="ranks">${items.slice(0,6).join('')}</ol>`+
    (items.length>6?`<details class="moreRows"><summary><span>Show all ${items.length}</span><span>Show less</span></summary><ol class="ranks">${items.slice(6).join('')}</ol></details>`:'')
}

function ring({rows,total}:DomainStats,sources:boolean){
  let offset=0
  const slices=rows.slice(0,5)
  const rest=total-sum(slices)
  if(rest>0)slices.push({label:'Remaining',value:rest})
  const denominator=Math.max(total,sum(slices))
  const arcs=slices.map(({value},i)=>{
    const angle=value/denominator*100
    const gap=slices.length===1?0:Math.min(.9,angle*.1)
    const arc=`<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="${palette[i]}" stroke-width="13"
        stroke-dasharray="${angle-gap} 100" stroke-dashoffset="-${offset}"/>`
    offset+=angle
    return arc
  }).join('')
  const since=new Date(historyStart).toLocaleDateString('en-US',{timeZone:'UTC',dateStyle:'medium'})
  return `<div class="mix"><h3>${sources?'Since '+since:'Global Total'}</h3>
    <div class="orbit"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="49" fill="none" stroke="#443d53" stroke-width="13"/>${arcs}</svg>
    <div><strong>${num(total)}</strong>Links Opened</div></div></div>`
}

function boardView(stats:DomainStats,board:Board){
  const sources=board==='sources'
  const {rows}=stats
  const empty=`<div class="noLeaders"><img alt="" src="art/pad.svg">
    ${sources?'<p class="fine">No source activity yet.</p>':''}<a class="bright" href="./" data-paste-link>Paste a Link</a></div>`
  return `<div class="twin ${sources?'bySource':''}"><section>
    ${rows.length?`<div class="rankLabels"><span>${sources?'Source':'Domain'}</span><span>Opens</span>${sources?'<span class="portion">Share</span>':''}</div>${leaders(rows,sources,stats.total)}`:empty}
    </section>${ring(stats,sources)}</div>`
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
  article.innerHTML=`<div class="insights"><div class="reportHead"><h1>Analytics</h1><div class="reportKitty panelKitty" aria-hidden="true"></div></div>
    <div class="reportPanel"><div class="statsContent">
    <div class="boardTitle"><h2>Global Leaderboard</h2>
      <div class="switches" role="group" aria-label="Rank by">
        <button data-board="domains" aria-pressed="true">Domains</button>
        <button data-board="sources" aria-pressed="false">Sources</button>
      </div></div>
    <div class="ranking" aria-live="polite"></div><section class="traffic"></section>${snapshot()}</div></div></div>`
  article.querySelector('.reportKitty')!.append(document.querySelector('.perch .fur')!.cloneNode())
  const content=article.querySelector<HTMLElement>('.ranking')!
  const header=article.querySelector<HTMLElement>('.boardTitle')!
  if(!boardEnabled){
    header.querySelector('.switches')!.remove()
    content.innerHTML='<p class="fine">This copy of KittyKit isn’t connected to the global leaderboard.</p>'
  }else{
    let sub:AbortController
    function show(board:Board){
      sub?.abort()
      sub=new AbortController()
      for(const b of header.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.board===board))
      let previous=''
      content.innerHTML='<p class="fine loadingRanks">Counting paws…</p>'
      const refresh=watchBoard(board,(stats,stale)=>{
        if(stats){
          const data=JSON.stringify(stats)
          if(data!==previous){
            const expanded=content.querySelector('details')?.open
            const focused=content.querySelector('summary:focus')
            content.innerHTML=boardView(stats,board)
            const more=content.querySelector('details')
            if(more && expanded)more.open=true
            if(focused)more?.querySelector('summary')?.focus({preventScroll:true})
            previous=data
          }
        }
        if(!stale)content.querySelector('.stale')?.remove()
        else if(!content.querySelector('.stale')){
          if(!stats)content.replaceChildren()
          content.insertAdjacentHTML('beforeend',
            `<div class="stale fine">${stats?'Showing the last counts.':'Kitty couldn’t reach the leaderboard.'} <button>Try again</button></div>`)
        }
      },sub.signal)
      content.onclick=e=>{if((e.target as Element).closest('.stale button'))refresh()}
    }
    header.onclick=e=>{
      const b=(e.target as HTMLElement).closest('button')
      if(!b || b.getAttribute('aria-pressed')==='true')return
      const board=b.dataset.board as Board
      track('dashboard_view',{section:board})
      show(board)
    }
    signal.addEventListener('abort',()=>sub.abort(),{once:true})
    show('domains')
    mountTraffic(article.querySelector<HTMLElement>('.traffic')!,signal)
  }
  // The first navigation may precede analytics setup on a direct page load.
  queueMicrotask(()=>{
    if(signal.aborted)return
    track('dashboard_open')
    track('dashboard_view',{section:'domains'})
  })
}
