// Optional build step. No Analytics reporting credentials enter Vite or the PWA.
export async function trafficSnapshot(property,token,request=fetch){
  if(!/^\d+$/.test(property || '') || !token)throw Error('Set GA4_PROPERTY_ID and GA4_READ_TOKEN for an aggregate report.')
  const end=new Date()
  end.setUTCDate(end.getUTCDate()-1)
  const start=new Date(end)
  start.setUTCDate(start.getUTCDate()-29)
  const day=date=>date.toISOString().slice(0,10)
  const range={startDate:day(start),endDate:day(end)}
  const url='https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport'
  const filter=(fieldName,value)=>({filter:{fieldName,stringFilter:{matchType:'EXACT',value}}})
  async function report(metric,dimensions=[],filterBy=[]){
    const response=await request(url,{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(20000),
      body:JSON.stringify({
        dateRanges:[range],metrics:[{name:metric}],dimensions:dimensions.map(name=>({name})),
        dimensionFilter:{andGroup:{expressions:[filter('hostName','kittykit.app'),...filterBy]}},
        orderBys:[{metric:{metricName:metric},desc:true}],limit:10,
      }),
    })
    if(!response.ok)throw Error('GA4 aggregate request failed ('+response.status+').')
    const data=await response.json()
    if(!Array.isArray(data.rows))throw Error('No report rows for kittykit.app. Check the property and reporting dates.')
    return data.rows.map(row=>{
      const value=Number(row.metricValues?.[0]?.value)
      if(!Number.isSafeInteger(value) || value<0)throw Error('Invalid aggregate count.')
      return {code:row.dimensionValues?.[0]?.value,value}
    })
  }
  const [traffic,ready,regions]=await Promise.all([
    report('activeUsers'),report('eventCount',[],[filter('eventName','link_ready')]),
    report('activeUsers',['countryId']),
  ])
  if(!traffic[0] || !ready[0])throw Error('Missing report totals.')
  // Only totals and high-volume countries may be embedded in the public HTML.
  const countries=regions.filter(r=>typeof r.code==='string' && /^[A-Z]{2}$/.test(r.code) && r.value>=10).slice(0,5)
  return {...range,users:traffic[0].value,links:ready[0].value,countries}
}
