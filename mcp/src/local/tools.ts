import type { McpServer } from '@modelcontextprotocol/server'
import { constants } from 'node:fs'
import { chmod, copyFile, lstat, mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, isAbsolute, join, parse } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { destination, getMedia, platforms, type Delivery } from './media.js'
import { analyticsAllowed, countSaved } from './count.js'
import { fileLimit, type Transport } from './transport.js'
import { convert, exportsList } from './convert.js'

const outputSchema = z.object({ file: z.string(), bytes: z.number().int().positive(), source:z.string().optional(), counted:z.boolean().optional() })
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

type Job = (out:string, signal:AbortSignal) => Promise<Delivery|string>
type Options = {channel?:'local_mcp'|'cli', analytics?:boolean, transport?:Transport, count?:typeof countSaved}
export const downloadSchema=z.strictObject({
  url:z.string().min(1).max(4096).describe('Direct public HTTPS file or a supported public post'),
  format:z.enum(['original','mp4','mp3']).optional().describe('Default original. Request MP4 video or MP3 audio when available.'),
  item:z.number().int().min(1).max(100).optional().describe('Gallery item, numbered from 1. Defaults to the first.'),
})
export function fileActions(base:string, options:Options={}) {
  let busy = false
  async function run(job:Job, signal:AbortSignal, error:string) {
    if (busy) return fail('A file is already being prepared. Try again once it finishes.')
    busy = true
    let scratch:string|undefined
    try {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(300000)])
      scratch = await mkdtemp(join(tmpdir(), 'kittykit-'))
      const temp = join(scratch, 'output')
      const delivery = await job(temp, deadline)
      const suffix = typeof delivery==='string'?delivery:delivery.suffix
      const bytes = (await stat(temp)).size
      deadline.throwIfAborted()
      if (!bytes || bytes>fileLimit || await realpath(base) !== base) throw Error()
      const file = 'kittykit-' + randomUUID() + '.' + suffix
      await chmod(temp, 0o600)
      await copyFile(temp, join(base,file), constants.COPYFILE_EXCL)
      // A save is complete only after the exclusive copy. A rejected counter
      // update must never make the assistant retry a successful download.
      const stats: {source?:string,counted?:boolean}={}
      if(typeof delivery!=='string'){
        stats.source=delivery.source
        if(options.analytics!==false && (options.count || analyticsAllowed())){
          try{stats.counted=options.count?await options.count(delivery):await countSaved(delivery,fetch,options.channel)}catch{stats.counted=false}
        }
      }
      return { structuredContent:{file,bytes,...stats}, content:[{ type:'text' as const, text:`Saved ${file} (${bytes} bytes) in the selected folder.` }] }
    } catch {
      return fail(signal.aborted ? 'Canceled.' : error)
    } finally {
      if (scratch) await rm(scratch, { recursive:true, force:true }).catch(() => {})
      busy = false
    }
  }

  return {
    save(input:z.infer<typeof downloadSchema>,signal:AbortSignal){
      if(!destination(input.url))return Promise.resolve(fail('Use a public HTTPS link without credentials or access tokens.'))
      return run((out,deadline)=>getMedia(input,out,deadline,options.transport),signal,
        'No file was saved. Check that the post is public, the item and format exist, and the file is under 1 GiB. Sources can be unavailable. For direct files use the original link.')
    },
    run,
  }
}

export function addFileTools(server:McpServer,base:string,options:Options={}){
  const {save,run}=fileActions(base,options)
  const counting=options.analytics!==false && analyticsAllowed()
  server.registerTool('download_file', {
    title:'Download a public post or file to the chosen folder',
    description:'Use when asked to save a file, video, Reel, clip, photo or audio from a public link the user may download. Supports direct files and '+platforms.join(', ')+'. The local KittyKit engine can send a public link or ID to matching providers. No credentials or private links. Creates a new file and returns its name and size.'+(counting?' Reports aggregate domain, source, channel, format and time counts to Firebase.':''),
    annotations:{ ...annotations, openWorldHint:true },
    inputSchema:downloadSchema, outputSchema,
  }, (input,ctx)=>save(input,ctx.mcpReq.signal))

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
