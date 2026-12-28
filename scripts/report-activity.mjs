// Offline report for a Firebase Console JSON export. No client credentials.
import {readFile} from 'node:fs/promises'
import {channels,activityFormats} from '../mcp/dist/local/catalog.js'

const file=process.argv[2]
if(!file)throw Error('Run npm run report:activity -- /path/to/activity.json')
const data=JSON.parse(await readFile(file,'utf8'))
const activity=data?.leaderboard?.activity??data?.activity??data
const rows=[]
for(const via of channels){
  const row={via}
  for(const action of ['links','downloads','shares']){
    const group=activity?.[action]?.[via]
    const formats=activityFormats.filter(k=>Number.isSafeInteger(group?.[k]) && group[k]>0)
    row[action]=formats.reduce((sum,key)=>sum+group[key],0)
    row[action+' by format']=formats.map(k=>k+' '+group[k]).join(', ')
  }
  if(row.links+row.downloads+row.shares)rows.push(row)
}
if(!rows.length)throw Error('No activity to display. Export the leaderboard/activity node in Firebase.')
console.table(rows)
const groups={Website:[], 'Phone sharing':['shortcut','shared_url','shared_text','shared_title','shared_file'],
  'MCP preview':['mcp'],'Local MCP':['local_mcp'],CLI:['cli'],'Local input':['file_drop','file_clipboard','picker'],Unknown:['unknown']}
const totals={}
for(const row of rows){
  const group=Object.keys(groups).find(k=>groups[k].includes(row.via))??'Website'
  const total=totals[group]??={links:0,downloadTaps:0,filesSaved:0,shareHandoffs:0}
  total.links+=row.links
  total[['local_mcp','cli'].includes(row.via)?'filesSaved':'downloadTaps']+=row.downloads
  total.shareHandoffs+=row.shares
}
console.table(totals)
console.log('Since attribution began. Older totals are excluded. A tap or share handoff cannot confirm delivery.')
