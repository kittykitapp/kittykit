import {diskThreshold,storeStream,storageMessage} from '../files/scratch'
import {videoEdition} from '../build'
import {previewSample} from '../media/preview-sample'

// The classic in-memory pipeline and metadata readers remain bounded.
export const limit = 256 * 1024 * 1024
export const fileLimit=videoEdition ? Infinity : limit
export const tooLarge = 'That’s over my 256 MiB limit. Try a smaller file.'
export type Report = ((text: string) => void) & {preview?:(sample:import('../media/first-frame').FrameSample)=>void}

export class HttpError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null) {
    super(`The site returned HTTP ${status}. Check the link and try again.`)
  }
}
export class UnreadableLink extends Error {}

export async function request(url: URL, signal: AbortSignal, redirect: RequestRedirect = 'follow', body?: URLSearchParams | string, accept?:string) {
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST', body,
    headers: {...(typeof body==='string'?{'Content-Type':'application/json'}:{}),...(accept?{Accept:accept}:{})},
    signal, redirect, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
  }).catch(() => {
    signal.throwIfAborted()
    throw new UnreadableLink('I couldn’t read this link. The site may limit browser access or be offline.')
  })
  if (!response.ok || !response.body || response.status === 206) {
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) throw Error('This site won’t share the file without access.')
    if (!response.ok) throw new HttpError(response.status, response.headers.get('Retry-After'))
    throw Error('I didn’t get a complete file.')
  }
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  const encoding=response.headers.get('content-encoding')
  const size=encoding && encoding!=='identity' ? 0 : Number(response.headers.get('content-length'))
  const ranges=body===undefined && response.headers.get('accept-ranges')?.toLowerCase()==='bytes' &&
    (!encoding || encoding==='identity')
  return {url: new URL(response.url), ranges, body: response.body, disposition: response.headers.get('content-disposition') || '', size: Number.isSafeInteger(size) && size>0 ? size : 0, type}
}

export type Source = Awaited<ReturnType<typeof request>>

// Limit the actual decoded response, even with compression, chunking or an incorrect header.
export async function read(source: Source, signal: AbortSignal, cap: number, message: string, report?: Report) {
  const {body, size} = source
  if (size > cap) {
    await body.cancel()
    throw Error(message)
  }
  const sample=report?.preview && (!size || size>128*1024) &&
    (!source.type || /^(?:video\/(?:mp4|webm|quicktime|x-m4v)|application\/octet-stream)$/.test(source.type))
    ? previewSample(source,signal,report.preview) : undefined
  let received = 0
  let last = -1
  let lastReport = 0
  const stream = body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      sample?.push(chunk)
      received += chunk.byteLength
      if (received > cap) throw Error(message)
      const percent = size > 0 ? Math.min(99, Math.floor(received / size * 100)) : 0
      // Active chunked transfers can have no Content-Length. Keep the
      // progress watchdog alive even while the displayed percent is unchanged.
      if (report && (percent !== last || performance.now()-lastReport >= (size?3000:400))) {
        lastReport = performance.now()
        report(size ? 'Fetching your file… ' + percent + '%' : 'Fetching your file… ' + (received/1e6).toFixed(1)+' MB')
      }
      last = percent
      controller.enqueue(chunk)
    },
  }), {signal})
  const toDisk=cap===Infinity && (!size || size>=diskThreshold)
  const data = await (toDisk ? storeStream(stream,signal) : new Response(stream).blob()).catch(error => {
    if(!stream.locked)void stream.cancel().catch(()=>{})
    if(error instanceof Error && error.message===storageMessage)throw error
    signal.throwIfAborted()
    throw Error(received > cap ? message : 'The connection dropped before I got the whole file.')
  }).finally(()=>sample?.stop())
  signal.throwIfAborted()
  if (!data.size) throw Error('That file is empty.')
  return data
}
