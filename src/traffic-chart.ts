import {track} from './analytics'
import {readTraffic,watchTotal} from './leaderboard'
import {historyStart,intervals,series,timeWindow,type Interval,type Metric} from './periods'

const names={views:'Page Views',links:'Links Opened'}
const intervalNames={hourly:'Hourly',daily:'Daily',weekly:'Weekly',monthly:'Monthly',yearly:'Yearly'}
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1})
const date=(t:number,options:Intl.DateTimeFormatOptions)=>new Date(t).toLocaleDateString('en-US',{timeZone:'UTC',...options})
const day=(t:number)=>date(t,{month:'short',day:'numeric'})
const hour=(t:number)=>String(new Date(t).getUTCHours()).padStart(2,'0')+':00'
function periodName(interval:Interval,time:number,next:number){
  switch(interval){
    case 'hourly':return day(time)+' · '+hour(time)
    case 'daily':return day(time)
    case 'weekly':return day(time)+' – '+day(next-1)
    case 'monthly':return date(time,{month:'short',year:'numeric'})
    case 'yearly':return String(new Date(time).getUTCFullYear())
  }
}

export function mountTraffic(root:HTMLElement,signal:AbortSignal){
  let metric:Metric='views',interval:Interval='daily'
  let job:AbortController|undefined
  let timer:number|undefined,loading=false,dirty=false
  let previous='',lastTotal:number|undefined
  const options=(choices:Record<string,string>,selected:string,field:string)=>
    Object.entries(choices).map(([id,text])=>`<button data-${field}="${id}" aria-pressed="${id===selected}">${text}</button>`).join('')
  root.innerHTML=`<div class="trafficHead"><h2>Global Traffic</h2>
    <div class="switches" role="group" aria-label="Metric">${options(names,metric,'metric')}</div></div>
    <div class="rangeControls"><div class="trafficStat"></div>
      <div class="periods" role="group" aria-label="Time interval">${options(intervalNames,interval,'interval')}</div></div>
    <div class="plot"></div><div class="chartError fine" hidden>Couldn’t refresh traffic. <button>Try again</button></div>`
  const stat=root.querySelector<HTMLElement>('.trafficStat')!
  const plot=root.querySelector<HTMLElement>('.plot')!
  const error=root.querySelector<HTMLElement>('.chartError')!
  function draw(points:ReturnType<typeof series>){
    const high=Math.max(1,...points.map(p=>p.value))
    const sum=points.reduce((n,p)=>n+p.value,0)
    const clipped=points[0].time<historyStart
    const label=clipped?'Since '+day(historyStart)+' · UTC':'Last '+intervals[interval]+' '+({hourly:'hours',daily:'days',weekly:'weeks',monthly:'months',yearly:'years'})[interval]+' · UTC'
    stat.innerHTML=`<strong title="${sum.toLocaleString()}">${compact.format(sum)}</strong> ${label}`
    const active=plot.querySelector<HTMLButtonElement>('button:focus')?.dataset.time
    const last=points.length-1
    const bars=points.map(({time,next,value,available},i)=>{
      const title=periodName(interval,time,next)
      const text=interval==='hourly'?hour(time):interval==='monthly'?date(time,{month:'short'}):interval==='weekly'?day(time):title
      const tick=i===last || (i%Math.ceil(last/4)===0 && i<last-1)
      const axis=tick?`<span class="tick" aria-hidden="true">${text}</span>`:''
      if(!available)return `<div class="beforeStart" aria-hidden="true">${axis}</div>`
      const description=title+' · '+value.toLocaleString()
      return `<button type="button" data-time="${time}" aria-label="${description} ${names[metric]}" style="--height:${100*value/high}%;--center:${100*(i+.5)/points.length}cqw">
        <i class="${value?'hasCount':'zeroCount'}"></i>${axis}
        <span class="barTip" aria-hidden="true">${description}</span></button>`
    }).join('')
    plot.innerHTML=`<div class="columns" role="group" aria-label="${intervalNames[interval]} ${names[metric]} in UTC">${bars}</div>`
    if(active)plot.querySelector<HTMLButtonElement>('[data-time="'+active+'"]')?.focus({preventScroll:true})
  }
  function schedule(ms:number){
    clearTimeout(timer)
    if(!signal.aborted && !document.hidden)timer=window.setTimeout(load,ms)
  }
  async function load(){
    clearTimeout(timer)
    job?.abort()
    if(signal.aborted || document.hidden)return
    const task=job=new AbortController()
    loading=true
    dirty=false
    const range=timeWindow(interval,Date.now())
    try{
      const data=await readTraffic(metric,range,task.signal)
      if(task.signal.aborted)return
      const points=series(range,data)
      const key=JSON.stringify(points)
      if(previous!==key)draw(points)
      previous=key
      error.hidden=true
    }catch{
      if(task.signal.aborted)return
      error.hidden=false
      if(!previous){plot.replaceChildren();stat.replaceChildren()}
    }finally{
      if(!task.signal.aborted){
        loading=false
        schedule(dirty?2500:60000)
      }
    }
  }
  function choose(){
    for(const b of root.querySelectorAll<HTMLButtonElement>('[data-metric],[data-interval]')){
      b.setAttribute('aria-pressed',String(b.dataset.metric===metric || b.dataset.interval===interval))
    }
    previous=''
    stat.textContent='…'
    error.hidden=true
    plot.innerHTML='<div class="columns loadingRanks" aria-label="Loading traffic"></div>'
    void load()
  }
  root.onclick=event=>{
    const button=(event.target as HTMLElement).closest('button')
    if(!button)return
    if(error.contains(button))return void load()
    if(button.dataset.time){
      const selected=button.classList.contains('selected')
      plot.querySelector('.selected')?.classList.remove('selected')
      if(!selected)button.classList.add('selected')
      return
    }
    if(button.getAttribute('aria-pressed')==='true')return
    if(button.dataset.metric)metric=button.dataset.metric as Metric
    else if(button.dataset.interval)interval=button.dataset.interval as Interval
    else return
    track('dashboard_view',{section:metric,interval})
    choose()
  }
  const off=watchTotal(value=>{
    if(metric==='links' && lastTotal!==undefined && lastTotal!==value && !dirty){
      dirty=true
      if(!loading)schedule(2500)
    }
    lastTotal=value
  })
  document.addEventListener('visibilitychange',load,{signal})
  signal.addEventListener('abort',()=>{job?.abort();clearTimeout(timer);off?.()},{once:true})
  choose()
}
