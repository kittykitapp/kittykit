const types: Record<string, string> = {
  png:'image/png', gif:'image/gif', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp',
  heif:'image/heif', heic:'image/heic', avif:'image/avif', bmp:'image/bmp', mp4:'video/mp4', webm:'video/webm', mov:'video/quicktime',
  mkv:'video/x-matroska', m4v:'video/mp4', mp3:'audio/mpeg', m4a:'audio/mp4', ogg:'audio/ogg',
  flac:'audio/flac', aac:'audio/aac', wav:'audio/wav', opus:'audio/ogg', pdf:'application/pdf',
  zip:'application/zip', txt:'text/plain', csv:'text/csv', tsv:'text/tab-separated-values',
  md:'text/markdown', markdown:'text/markdown', json:'application/json', ico:'image/x-icon',
  apng:'image/apng', jpe:'image/jpeg', oga:'audio/ogg', aif:'audio/aiff', aiff:'audio/aiff',
}
const sourceExtensions=new Set('log yaml yml toml ini xml html htm css js jsx tsx py rb rs sql sh srt vtt jsonl ndjson'.split(' '))
export const extension = (name: string) => name.match(/\.([a-z\d_-]{1,16})$/i)?.[1].toLowerCase() || ''
export function fileType(name: string, mime: string) {
  mime=mime.toLowerCase().split(';')[0].trim()
  if (mime==='image/jpg'||mime==='image/pjpeg')return 'image/jpeg'
  if (mime==='image/x-png')return 'image/png'
  if (mime === 'application/ogg') return 'audio/ogg'
  if (!mime || mime === 'application/octet-stream') return types[extension(name)] || 'application/octet-stream'
  return mime
}
export function kindOf(file: File) {
  const type = fileType(file.name,file.type)
  if (type === 'application/pdf') return 'pdf'
  if (/^application\/(?:x-)?zip(?:-compressed)?$/.test(type)) return 'zip'
  if (type.startsWith('text/') || ['application/json','application/xml','application/javascript','application/x-markdown'].includes(type)
    || (type==='application/octet-stream' && sourceExtensions.has(extension(file.name)))) return 'text'
  if (/^image\/(png|gif|jpeg|avif|heic|heif|webp|bmp|apng|x-icon|vnd\.microsoft\.icon)$/.test(type)) return 'image'
  if (type.startsWith('audio/')) return 'audio'
  if (type.startsWith('video/')) return 'video'
  return 'file'
}
export function sizeLabel(bytes: number) {
  // Use decimal MB so the original, the two tracks and the result agree.
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(2)+' GB'
  if (bytes < 1000) return bytes.toLocaleString() + ' B'
  return bytes < 1e6 ? Math.ceil(bytes / 1000) + ' KB' : (bytes / 1e6).toFixed(1) + ' MB'
}
export function filename(url: URL, type: string, disposition: string) {
  const encoded = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1]
  const plain = disposition.match(/filename\s*=\s*(?:"([^"]+)"|([^;]+))/i)
  let name = encoded || plain?.[1] || plain?.[2] || url.pathname.split('/').pop() || ''
  if (encoded || !plain) {
    try { name = decodeURIComponent(name) } catch { /* Keep the original path segment. */ }
  }
  name = name.split(/[\\/]/).pop()!.replace(/[\p{C}<>:"|?*]/gu,'_').trim().replace(/^\.+|[. ]+$/g,'')
  const ext = extension(name)
  if (ext) return name.slice(0,-ext.length-1).slice(0,140) + '.' + ext
  const inferred = Object.keys(types).find(key => types[key] === type) ||
    ({'application/x-zip-compressed':'zip','application/octet-stream':'bin'} as Record<string,string>)[type]
  return (name.slice(0,140) || 'KittyKit') + (inferred ? '.' + inferred : '')
}

export async function validate(file:File,signal:AbortSignal,checkFrame=false){
  const kind=kindOf(file)
  if(!file.size)throw Error('That file is empty.')
  if(!['image','audio','video'].includes(kind))return
  const player=document.createElement(kind==='image'?'img':kind==='audio'?'audio':'video')
  signal.throwIfAborted()
  const url=URL.createObjectURL(file)
  try{
    await new Promise<void>((resolve,reject)=>{
      const fail=()=>{signal.removeEventListener('abort',fail); reject(Error('That file won’t open. Try another link.'))}
      const ready=()=>{ signal.removeEventListener('abort', fail); resolve() }
      signal.addEventListener('abort',fail,{once:true})
      player.onerror=fail
      if(player instanceof HTMLImageElement)player.onload=ready
      else if(checkFrame && player instanceof HTMLVideoElement){
        player.preload='auto'
        player.muted=true
        player.playsInline=true
        player.onloadeddata=()=>player.videoWidth && player.videoHeight?ready():fail()
      }else player.onloadedmetadata=ready
      player.src=url
    })
  }finally{
    player.onerror=null
    player.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}
