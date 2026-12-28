import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { fileURLToPath } from 'node:url'
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'

const folder = await mkdtemp(join(tmpdir(), 'kittykit-files-check-'))
const client = new Client({name:'kittykit-file-check', version:'1.0.0'})
try {
  const source = new URL('../../public/art/icon-192.png', import.meta.url)
  await copyFile(source,join(folder,'original.png'))
  await client.connect(new StdioClientTransport({
    // Stdio only inherits a few safe variables. Pass the fixture marker
    // deliberately, never forward the runner's credentials or full environment.
    env:process.env.GITHUB_ACTIONS==='true' ? {KITTYKIT_TEST_FIXTURES:'1',GITHUB_ACTIONS:'true'} : {},
    command:process.execPath, args:[fileURLToPath(new URL('../dist/stdio.js',import.meta.url)), '--folder',folder,'--no-analytics'],
  }))
  const tools = (await client.listTools()).tools
  assert.deepEqual(tools.map(t=>t.name).sort(),['captions_to_text','convert_file','download_file','prepare_kittykit_link'])
  const call = (name,args)=>client.callTool({name,arguments:args}, undefined, {timeout:70000})
  const exported = async (name,args)=>{
    const result=await call(name,args)
    assert.ok(!result.isError, result.content[0].text)
    const {file,bytes}=result.structuredContent
    assert.match(file,/^kittykit-[\da-f-]+\.[a-z\d]+$/)
    const data=await readFile(join(folder,file))
    assert.equal(data.length,bytes)
    console.log('Saved',args.format ?? 'direct file',bytes,'bytes')
    return data
  }
  for (const url of ['https://localhost/test','https://example.org/?token=private','https://127.0.0.1/']) {
    assert.ok((await call('download_file',{url})).isError)
  }
  assert.ok((await call('convert_file',{file:'../original.png',format:'jpeg'})).isError)
  assert.deepEqual(await readdir(folder),['original.png'])
  const image = await exported('convert_file',{file:'original.png',format:'webp'})
  assert.equal(image.toString('ascii',8,12),'WEBP')
  assert.deepEqual(await readFile(source),await readFile(join(folder,'original.png')))

  const pdf = await PDFDocument.create()
  pdf.addPage().drawText('KittyKit fixture')
  pdf.addPage().drawText('Second page')
  await writeFile(join(folder,'sample.pdf'),await pdf.save())
  const pages = await exported('convert_file',{file:'sample.pdf',format:'split'})
  assert.equal(pages.toString('ascii',0,2),'PK')
  const audio=Buffer.alloc(16044)
  audio.write('RIFF')
  audio.writeUInt32LE(audio.length-8,4)
  audio.write('WAVEfmt ',8)
  audio.writeUInt32LE(16,16)
  audio.writeUInt16LE(1,20)
  audio.writeUInt16LE(1,22)
  audio.writeUInt32LE(8000,24)
  audio.writeUInt32LE(16000,28)
  audio.writeUInt16LE(2,32)
  audio.writeUInt16LE(16,34)
  audio.write('data',36)
  audio.writeUInt32LE(audio.length-44,40)
  await writeFile(join(folder,'silence.wav'),audio)
  const mp3=await exported('convert_file',{file:'silence.wav',format:'mp3'})
  assert.ok(mp3.toString('ascii',0,3)==='ID3'||mp3[0]===255)
  if (process.argv.includes('--live')) {
    const text=await exported('download_file',{url:'https://www.rfc-editor.org/rfc/rfc2606.txt'})
    assert.match(text.toString(),/Reserved Top Level DNS Names/)
  }
} finally {
  await client.close()
  await rm(folder,{recursive:true,force:true})
}
