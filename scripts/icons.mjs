import sharp from 'sharp'
import {writeFile} from 'node:fs/promises'

const source='design/kitty-glow.png'
const png=size=>sharp(source).resize(size,size).png().toBuffer()
for(const size of [32,48,180,192,512])await writeFile('public/art/icon-'+size+'.png',await png(size))
await sharp(source).resize(1024,1024).jpeg({quality:92}).toFile('public/art/kittykit-share.jpg')

// Crawlers and system share sheets can ask for the conventional root icon.
const sizes=[16,32,48]
const directory=Buffer.alloc(6+sizes.length*16)
directory.writeUInt16LE(1,2)
directory.writeUInt16LE(sizes.length,4)
const parts=[directory]
let offset=directory.length
for(const [index,size] of sizes.entries()){
  const image=await png(size)
  const at=6+index*16
  directory[at]=directory[at+1]=size
  directory.writeUInt16LE(1,at+4)
  directory.writeUInt16LE(32,at+6)
  directory.writeUInt32LE(image.length,at+8)
  directory.writeUInt32LE(offset,at+12)
  parts.push(image)
  offset+=image.length
}
await writeFile('public/favicon.ico',Buffer.concat(parts))
