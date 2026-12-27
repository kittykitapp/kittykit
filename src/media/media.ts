import {singleFile,videoEdition} from '../build'
import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg'
import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'
import {limit, tooLarge} from '../sources/source'
import diskCoreURL from './disk-core.js?url'
import {workingFile} from '../files/scratch'

export type Format = 'mp3' | 'mp4'
type Progress = (percent: number, label: string) => void
type Inputs = { file: File; resolution?: number; audioFile?: File; audioKbps?:number }
export type Output = { blob: Blob; name: string; format: Format; resolution?: number; hasAudio: boolean }
type Track = {
  index: number
  codec_type: string
  codec_name: string
  pix_fmt?: string
  channels?: number
  width?: number
  height?: number
  disposition?: { attached_pic?: number }
}

// The browser can read local files in slices, but the output and any downloaded
// input may each need several copies in memory while the worker is running.
const input = '/input/source'
const readOptions = ['-v', 'error', '-protocol_whitelist', 'file']
const invalidMedia = 'Couldn’t read this media. Try another video link.'

class MediaError extends Error {}

export async function converterURL(signal: AbortSignal) {
  if (!import.meta.env.PROD || singleFile) return wasmURL
  try {
    const compressed = await fetch(wasmURL + '.bin', { signal })
    if (!compressed.ok || !compressed.body) throw Error('Converter unavailable')
    const bytes = compressed.body.pipeThrough(new DecompressionStream('gzip'))
    const wasm = await new Response(bytes, { headers: { 'Content-Type': 'application/wasm' } }).blob()
    signal.throwIfAborted()
    return URL.createObjectURL(wasm)
  } catch (error) {
    signal.throwIfAborted()
    throw new MediaError('Couldn’t load the converter. Check your connection and try again. If needed, save the original before refreshing KittyKit.', {cause:error})
  }
}

async function tracks(ffmpeg: FFmpeg, path: string, reportName: string): Promise<Track[]> {
  // ffprobe in core 0.12.10 can return -1 on success. Check the JSON itself.
  await ffmpeg.ffprobe([
    ...readOptions, '-show_entries',
    'stream=index,codec_type,codec_name,pix_fmt,channels,width,height:stream_disposition=attached_pic',
    '-of', 'json', '-o', reportName, path,
  ])
  const report = await ffmpeg.readFile(reportName, 'utf8')
  const result = JSON.parse(String(report))
  if (!result.streams?.length) throw new MediaError(invalidMedia)
  return result.streams
}

function encodeOptions(streams: Track[], format: Format, resolution?: number, separateAudio?: Track[], audioKbps?:number): string[] {
  const audio = (separateAudio ?? streams).find(t => t.codec_type === 'audio')
  if (separateAudio && !audio) throw new MediaError('The downloaded audio track is missing.')
  const video = streams.find(t => t.codec_type === 'video' && !t.disposition?.attached_pic)

  if (format === 'mp3') {
    if (!audio) throw new MediaError('This file has no audio track. Choose MP4 to save the video.')
    return [
      '-map', `0:${audio.index}`,
      ...(audioKbps ? ['-c:a','libmp3lame','-b:a',audioKbps+'k'] : audio.codec_name === 'mp3' ? ['-c:a', 'copy'] : ['-c:a', 'libmp3lame', '-q:a', '2']),
      ...((audio.channels ?? 0) > 2 ? ['-ac', '2'] : []),
    ]
  }

  if (!video) throw new MediaError('This file has no video track. Choose MP3 to save the audio.')
  // Avoid a slow, lossy re-encode when the source codecs already work in MP4.
  const copyVideo = !resolution && video.codec_name === 'h264' && video.pix_fmt === 'yuv420p'
  return [
    '-map', `0:${video.index}`, '-map', separateAudio ? '1:a:0' : '0:a:0?',
    ...(copyVideo ? ['-c:v', 'copy'] : [
      '-c:v', 'libx264', '-preset', resolution ? 'veryfast' : 'ultrafast', '-crf', resolution ? '28' : '22', '-pix_fmt', 'yuv420p',
      '-vf', resolution ? `scale='if(gt(iw,ih),-2,${resolution})':'if(gt(iw,ih),${resolution},-2)'` : 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
    ]),
    ...(videoEdition && resolution && audio ? ['-c:a','aac','-b:a','96k','-ar','44100','-ac',String(Math.min(2,audio.channels || 2))]
      : audio?.codec_name === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2']),
    '-movflags', '+faststart',
  ]
}


export async function convert(
  source: Inputs,
  target: Format | 'preview' | 'join',
  wasm: string,
  signal: AbortSignal,
  progress: Progress,
): Promise<Output> {
  signal.throwIfAborted()
  // Reuse the separate soundtrack for exports and additional video qualities.
  const {file,audioFile} = target === 'mp3' && source.audioFile ? {file:source.audioFile} : source
  if (!file.size) throw new MediaError('This file is empty. Try a different clip.')
  const joining = target === 'join'
  const size=file.size+(audioFile?.size ?? 0)
  // A file:// standalone build has to copy inputs into memory. On the
  // hosted PWA, WORKERFS can read the input in slices regardless of size.
  const budget = joining && !singleFile ? 768 * 1024 * 1024 : limit
  const memoryError=videoEdition
    ? 'This browser needs more working space to convert this file. You can still save the original.'
    : joining ? 'This pair is too large to join here.' : tooLarge
  if((singleFile || !videoEdition) && size>budget)throw new MediaError(memoryError)
  // createSyncAccessHandle is exposed in the dedicated worker only.
  const disk=await workingFile(signal)
  signal.throwIfAborted()
  const moduleURL=new URL(disk?diskCoreURL:coreURL,document.baseURI)
  if(disk){
    moduleURL.searchParams.set('file',disk.handle.name)
    moduleURL.searchParams.set('core',new URL(coreURL,document.baseURI).href)
  }
  let completed=false

  const ffmpeg = new FFmpeg()
  // Aborting an individual ffmpeg message leaves the encoder running. End the
  // worker itself to stop it immediately and release the whole virtual disk.
  signal.addEventListener('abort', ffmpeg.terminate, { once: true })
  let failure = singleFile
    ? 'Couldn’t load the built-in converter. Reopen KittyKit in a current browser and try again.'
    : 'Couldn’t load the local converter. Reopen KittyKit while online and try again.'
  const loadTimeout = setTimeout(ffmpeg.terminate, 120_000)
  try {
    progress(-1, 'Loading converter')
    await ffmpeg.load({ coreURL:disk ? moduleURL.href : coreURL, wasmURL: wasm })
    clearTimeout(loadTimeout)
    failure = invalidMedia
    progress(-1, 'Reading media')
    const blobs = [{ name: 'source', data: file }]
    if (audioFile) blobs.push({name:'audio',data:audioFile})
    await ffmpeg.createDir('/input')
    if (singleFile) {
      // WORKERFS uses FileReaderSync, which can fail across file:// origins.
      for (const { name, data } of blobs) {
        const buffer = await data.arrayBuffer()
        signal.throwIfAborted()
        await ffmpeg.writeFile('/input/' + name, new Uint8Array(buffer))
      }
    } else {
      await ffmpeg.mount(FFFSType.WORKERFS, { blobs }, '/input')
    }
    const streams = await tracks(ffmpeg, input, 'tracks.json')
    const picture = streams.find(track => track.codec_type === 'video' && !track.disposition?.attached_pic)
    const format = target === 'preview' ? (picture ? 'mp4' : 'mp3') : target === 'join' ? 'mp4' : target
    const audio = audioFile ? await tracks(ffmpeg, '/input/audio', 'audio.json') : undefined
    if (joining && (!picture || !['h264','av1'].includes(picture.codec_name) ||
      !audio?.some(t => t.codec_type === 'audio' && t.codec_name === 'aac'))) {
      throw new MediaError('Choose the original video and audio files from this page.')
    }
    if(videoEdition && source.resolution && picture?.codec_name==='av1'){
      throw new MediaError('This browser couldn’t compress AV1 video. You can save the original or try a browser with AV1 support.')
    }
    const options = joining ? ['-map','0:v:0','-map','1:a:0','-c','copy']
      : encodeOptions(streams, format, source.resolution, audio, source.audioKbps)
    const resolution = format === 'mp4' && picture?.width && picture.height
      ? source.resolution ?? Math.min(picture.width, picture.height) : undefined
    const hasAudio = (audio ?? streams).some(t => t.codec_type === 'audio')

    const label = `Creating ${format.toUpperCase()}`
    let last = 0
    progress(0, label)
    ffmpeg.on('progress', ({ progress: fraction }) => {
      const percent = Math.min(98, Math.floor(fraction * 98))
      if (percent > last) {
        last = percent
        progress(percent, label)
      }
    })
    failure = `Couldn’t create this ${format.toUpperCase()}. Try a shorter clip or another file.`
    const output = `result.${format}`
    const status = await ffmpeg.exec([
      ...readOptions, '-i', input, ...(audioFile ? ['-protocol_whitelist','file','-i','/input/audio'] : []),
      ...options, '-map_metadata', '-1',
      '-abort_on', 'empty_output', ...(disk?[]:['-fs',String(budget)]), output,
    ])
    if (status !== 0) throw new MediaError(failure)
    progress(99, 'Finishing')
    const type=format==='mp3'?'audio/mpeg':'video/mp4'
    let blob:Blob
    if(disk){
      blob=await disk.result(type)
      if(!blob.size)throw new MediaError(failure)
    }else{
      const bytes=await ffmpeg.readFile(output)
      if(typeof bytes==='string' || !bytes.length || !(bytes.buffer instanceof ArrayBuffer))throw new MediaError(failure)
      // The in-memory fallback stops successfully at -fs. Never offer a partial.
      if(bytes.length>=budget)throw new MediaError(memoryError)
      blob=new Blob([bytes.buffer],{type})
    }
    const base = source.file.name.replace(/\.[^.]+$/, '').replace(/[\p{C}<>:"/\\|?*]/gu, '_').trim().slice(0, 100) || 'KittyKit'
    progress(100, 'Ready to save')
    const name = base + (source.audioKbps ? '-compressed' : resolution ? '-' + resolution + 'p' : '') + '.' + format
    completed=true
    return { blob, name, resolution, format, hasAudio }
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof MediaError) throw error
    throw new MediaError(failure, { cause: error })
  } finally {
    clearTimeout(loadTimeout)
    signal.removeEventListener('abort', ffmpeg.terminate)
    ffmpeg.terminate()
    if(!completed)disk?.remove()
  }
}
