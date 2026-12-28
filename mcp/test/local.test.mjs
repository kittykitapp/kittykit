import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chosenFolder, localInput } from '../dist/local/tools.js'
import { isPublicIP } from '../dist/local/download.js'

test('local tools reject private, loopback and mapped addresses', () => {
  for (const address of ['127.0.0.1','192.168.2.1','169.254.169.254','10.0.1.2','0.0.0.0','::1','::','fe80::2','fc00::2','::ffff:127.0.0.1','224.1.1.1']) {
    assert.equal(isPublicIP(address), false, address)
  }
  for (const address of ['1.1.1.1','2606:4700:4700::1111']) assert.ok(isPublicIP(address))
})

test('only a named, regular file in an explicitly selected folder is accepted', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'kittykit-folder-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const folder = await chosenFolder(dir)
  await assert.rejects(chosenFolder('.'))
  await assert.rejects(chosenFolder('/'))
  await writeFile(join(folder,'demo.txt'),'test')
  await symlink(join(folder,'demo.txt'), join(folder,'alias.txt'))
  assert.equal(await localInput(folder,'demo.txt'), join(folder,'demo.txt'))
  for (const bad of ['demo.txt.exe','../demo.txt','C:\\demo.txt','alias.txt','.hidden.txt','sub/demo.txt',join(folder,'demo.txt')]) {
    await assert.rejects(localInput(folder,bad))
  }
})
