import {extension} from './files'

// Never treat an unrecognised suffix (which can contain a name or ID) as a label.
export const formats='jpg png webp gif avif heic heif tiff bmp svg ico raw dng psd mp4 mov webm mkv m4v avi mpeg 3gp m2ts flv wmv mp3 m4a wav flac aac ogg opus aiff wma pdf epub zip rar 7z tar gz bz2 xz txt csv md json xml html doc docx xls xlsx ppt pptx odt ods odp rtf pages numbers key other'.split(' ')
const aliases:Record<string,string>={markdown:'md',jpeg:'jpg',jpe:'jpg',tif:'tiff',mpg:'mpeg',oga:'ogg',aif:'aiff',htm:'html'}
const mime:Record<string,string>={
  'image/jpeg':'jpg','image/svg+xml':'svg','image/png':'png','image/webp':'webp','image/gif':'gif',
  'audio/mpeg':'mp3','audio/mp4':'m4a','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg',
  'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','video/x-matroska':'mkv',
  'application/pdf':'pdf','application/zip':'zip','application/json':'json','text/plain':'txt','text/csv':'csv',
}
export function inputFormat(file:Pick<File,'name'|'type'>){
  const ext=extension(file.name)
  const code=Object.hasOwn(aliases,ext)?aliases[ext]:ext
  if(formats.includes(code))return code
  return Object.hasOwn(mime,file.type)?mime[file.type]:'other'
}
