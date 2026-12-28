import type { McpServer } from '@modelcontextprotocol/server'
import { constants } from 'node:fs'
import { chmod, copyFile, lstat, mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, isAbsolute, join, parse } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { publicHost } from '../handoff.js'
import { download } from './download.js'
import { convert, exportsList } from './convert.js'

const outputSchema = z.object({ file: z.string(), bytes: z.number().int().positive() })
const annotations = { readOnlyHint:false, destructiveHint:false, idempotentHint:false }
const fail = (text:string) => ({ isError:true, content:[{ type:'text' as const, text }] })

export async function chosenFolder(folder:string) {
  if (!isAbsolute(folder)) throw Error('Use an absolute folder path.')
  const base = await realpath(folder)
  if (parse(base).root === base || !(await stat(base)).isDirectory()) throw Error('Choose an existing work folder.')
  return base
}

export async function localInput(base:string, name:string) {
  if (basename(name) !== name || /[\\/:\x00-\x1f]/.test(name) || name.startsWith('.') ||
      !/\.(png|jpe?g|gif|webp|avif|mp4|webm|mkv|mov|m4a|mp3|wav|aac|flac|ogg|pdf|txt|md|csv|json|docx|pptx|xlsx)$/i.test(name)) throw Error()
  const file = join(base, name)
  const info = await lstat(file)
  if (!info.isFile() || info.nlink !== 1 || await realpath(file) !== file) throw Error()
  return file
}

type Job = (out:string, signal:AbortSignal) => Promise<string>
export function addFileTools(server:McpServer, base:string) {
  let busy = false
  async function run(job:Job, signal:AbortSignal, error:string) {
    if (busy) return fail('A file is already being prepared. Try again once it finishes.')
    busy = true
    let scratch:string|undefined
    try {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(300000)])
      scratch = await mkdtemp(join(tmpdir(), 'kittykit-'))
      const temp = join(scratch, 'output')
      const suffix = await job(temp, deadline)
      const bytes = (await stat(temp)).size
      deadline.throwIfAborted()
      if (!bytes || await realpath(base) !== base) throw Error()
      const file = 'kittykit-' + randomUUID() + '.' + suffix
      await chmod(temp, 0o600)
      await copyFile(temp, join(base,file), constants.COPYFILE_EXCL)
      return { structuredContent:{file,bytes}, content:[{ type:'text' as const, text:`Saved ${file} (${bytes} bytes) in the selected folder.` }] }
    } catch {
      return fail(signal.aborted ? 'Canceled.' : error)
    } finally {
      if (scratch) await rm(scratch, { recursive:true, force:true }).catch(() => {})
      busy = false
    }
  }

  server.registerTool('download_file', {
    title:'Save a public file in the selected local folder',
    description:'Use only on an explicit request for a direct public HTTPS file the user can save. No private links, logins, HTML pages or social posts. Use prepare_kittykit_link for posts. Creates a new file, never executes it.',
    annotations:{ ...annotations, openWorldHint:true },
    inputSchema:z.strictObject({ url:z.string().max(4096) }), outputSchema,
  }, ({url}, ctx) => {
    if (!publicHost(url)) return fail('Use a direct public HTTPS file without credentials.')
    return run((out,signal)=>download(url,out,signal,1024**3), ctx.mcpReq.signal,
      'Could not save this file. Check that it is a public direct file under 1 GiB. For a post, use prepare_kittykit_link.')
  })

  server.registerTool('convert_file', {
    title:'Export a file in the selected local folder',
    description:'Make a new copy using KittyKit on this computer. Use a single filename supplied by the user. MP3 needs sound. PDF split produces a ZIP, page-png exports the first page, text uses the available text layer or document preview. Available formats depend on the file.',
    annotations:{ ...annotations, openWorldHint:false },
    inputSchema:z.strictObject({ file:z.string().min(1).max(255), format:z.enum(exportsList) }), outputSchema,
  }, ({file,format},ctx) => run(async(out,signal)=>{
    const input = await localInput(base,file)
    return convert(input,format,out,signal)
  }, ctx.mcpReq.signal, 'No new file was made. Check the filename and supported formats. Compression skips larger copies. Check the web build and Playwright Chromium installation.'))
}
