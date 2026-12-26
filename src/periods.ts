// All devices use the same UTC boundaries. Weeks start on Monday.
const hour=3600000,day=24*hour
export const historyStart=Date.UTC(2026,11,26,23)
export const intervals={hourly:24,daily:14,weekly:12,monthly:12,yearly:5} as const
export type Interval=keyof typeof intervals
export type Metric='links'|'views'
export const bucketKeys=(time:number)=>({
  hour:'hours/t'+(time-time%hour),day:'days/t'+(time-time%day),
})
export type WindowRange=ReturnType<typeof timeWindow>
export function timeWindow(interval:Interval,now:number){
  const date=new Date(now)
  const year=date.getUTCFullYear(),month=date.getUTCMonth()
  const today=now-now%day
  const monday=today-((date.getUTCDay()+6)%7)*day
  const size=intervals[interval]
  const step=interval==='hourly'?hour:day
  function boundary(offset:number){
    switch(interval){
      case 'hourly':return now-now%hour+offset*hour
      case 'daily':return today+offset*day
      case 'weekly':return monday+offset*day*7
      case 'monthly':return Date.UTC(year,month+offset,1)
      case 'yearly':return Date.UTC(year+offset,0,1)
    }
  }
  const boundaries=Array.from({length:size+1},(_,i)=>boundary(i-size+1))
  const start=boundaries[0]
  const limit=Math.floor((now-start)/step)+1
  return {unit:interval==='hourly'?'hours':'days',boundaries,start,limit,step}
}

export function series(range:WindowRange,counts:Map<number,number>){
  const {boundaries,start,step,limit}=range
  const end=start+step*limit
  return boundaries.slice(0,-1).map((time,i)=>{
    const next=boundaries[i+1]
    let value=0
    for(let t=time;t<Math.min(next,end);t+=step)value+=counts.get(t)??0
    return {time,next,value,available:next>historyStart}
  })
}
