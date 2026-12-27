import {choose} from '../ui/choices'
import {address, type Candidate} from '../sources/discovery'
import {videoEdition} from '../build'
import {asFile,storeStream} from './scratch'
import {request, read, limit, tooLarge, type Source, type Report} from '../sources/source'

const unsupported = 'I can open complete, unencrypted streams with the sound and picture together.'
const invalid = 'Part of this stream is missing. I stopped before saving a broken copy.'

async function playlist(source: Source, signal: AbortSignal) {
  const file = await read(source, signal, 512 * 1024, 'This playlist is too big to open here.')
  const lines = (await file.text()).trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  if (lines[0] !== '#EXTM3U') throw Error(invalid)
  // Never fetch key URLs, live streams, external audio tracks or partial byte ranges.
  const blocked = /^#EXT-X-(?:KEY|SESSION-KEY|BYTERANGE|MEDIA|DISCONTINUITY|GAP|PART|I-FRAMES-ONLY|SKIP|DEFINE)(?::|$)/
  if (lines.some(line => blocked.test(line))) {
    throw Error(unsupported)
  }
  return lines
}

export async function assemble(source: Source, signal: AbortSignal, report: Report) {
  let lines = await playlist(source, signal)
  const variants: Candidate[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXT-X-STREAM-INF:')) continue
    const url = address(lines[i + 1], source.url, source.url)
    if (!url || lines[i+1].startsWith('#')) throw Error(invalid)
    const resolution = lines[i].match(/RESOLUTION=([0-9]+x[0-9]+)/)?.[1]
    const rate = Number(lines[i].match(/BANDWIDTH=(\d+)/)?.[1])
    const label = [resolution, rate ? Math.round(rate / 1000) + ' kbps' : ''].filter(Boolean).join(' · ')
    variants.push({url, label})
    if (variants.length > 24) throw Error(unsupported)
  }
  if (variants.length) {
    const url = await choose(variants, source.url, signal)
    source = await request(url, signal, 'error')
    lines = await playlist(source, signal)
  }
  if (!lines.includes('#EXT-X-ENDLIST') || lines.some(line => line.startsWith('#EXT-X-STREAM-INF:'))) {
    throw Error(unsupported)
  }

  const parts: URL[] = []
  let hasInit = false
  let segment = false
  for (const line of lines) {
    if (line === '#EXT-X-ENDLIST') break
    let path = line
    if (line.startsWith('#EXT-X-MAP:')) {
      if (parts.length || line.includes('BYTERANGE=')) throw Error(unsupported)
      path = line.match(/URI="([^"]+)"/)?.[1] || ''
      hasInit = true
    } else if (line.startsWith('#EXTINF:')) {
      if (segment) throw Error(invalid)
      segment = true
      continue
    } else if (line.startsWith('#')) continue
    else if (!segment) throw Error(invalid)
    else segment = false
    const url = address(path, source.url, source.url)
    // Limit fan-out to the chosen playlist's own host. No arbitrary URLs in FFmpeg.
    if (!url || url.origin !== source.url.origin || parts.length >= 1024) throw Error(unsupported)
    parts.push(url)
  }
  if (segment || parts.length <= Number(hasInit)) throw Error(invalid)
  // Concatenate in order, with at most one network reader active. Hold only
  // the signature bytes of each segment. Never hand URLs to the converter.
  if(videoEdition){
    let index=0,received=0,reader:ReadableStreamDefaultReader<Uint8Array>|undefined
    const head=new Uint8Array(376)
    const body=new ReadableStream<Uint8Array>({
      async pull(controller){
        while(true){
          if(!reader){
            if(index===parts.length){controller.close();return}
            signal.throwIfAborted()
            report(`Gathering your clip… ${index+1} of ${parts.length}`)
            reader=(await request(parts[index],signal,'error')).body.getReader()
            received=0
            head.fill(0)
          }
          const {value,done}=await reader.read()
          if(done){
            reader.releaseLock()
            reader=undefined
            if(hasInit){
              const box=String.fromCharCode(...head.subarray(4,8))
              if(index===0 ? box!=='ftyp' : !['styp','moof','sidx','emsg'].includes(box))throw Error(invalid)
            }else if(received%188!==0 || head[0]!==0x47 || head[188]!==0x47)throw Error(invalid)
            index++
            continue
          }
          if(received<head.length)head.set(value.subarray(0,head.length-received),received)
          received+=value.byteLength
          controller.enqueue(value)
          return
        }
      },
      cancel(){return reader?.cancel()},
    })
    const blob=await storeStream(body,signal).catch(error=>{
      if(!body.locked)void body.cancel().catch(()=>{})
      throw error
    })
    return asFile(blob,hasInit?'KittyKit.mp4':'KittyKit.ts',hasInit?'video/mp4':'video/mp2t')
  }
  const blobs: Blob[] = []
  let remaining = limit
  for (const [i, url] of parts.entries()) {
    signal.throwIfAborted()
    report(`Gathering your clip… ${i + 1} of ${parts.length}`)
    const part = await request(url, signal, 'error')
    const blob = await read(part, signal, remaining, tooLarge)
    const header = new Uint8Array(await blob.slice(0, 376).arrayBuffer())
    if (hasInit) {
      const box = String.fromCharCode(...header.slice(4,8))
      if (i === 0 ? box !== 'ftyp' : !['styp','moof','sidx','emsg'].includes(box)) throw Error(invalid)
    } else if (blob.size % 188 !== 0 || header[0] !== 0x47 || header[188] !== 0x47) throw Error(invalid)
    remaining -= blob.size
    blobs.push(blob)
  }
  // The normal validation and local export path handles the joined file.
  return new File(blobs, hasInit ? 'KittyKit.mp4' : 'KittyKit.ts', {type: hasInit ? 'video/mp4' : 'video/mp2t'})
}
