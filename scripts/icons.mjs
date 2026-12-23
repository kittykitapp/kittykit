import sharp from 'sharp'
import {readFile} from 'node:fs/promises'

const mark=(await readFile('public/art/mark.svg','utf8')).replace(/^.*?>/,'').replace('</svg>','')
for(const size of [192,512]){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 150 150"><rect width="150" height="150" fill="#bfdef9"/><g transform="translate(20 27)">${mark}</g></svg>`
  await sharp(Buffer.from(svg)).png().toFile(`public/art/icon-${size}.png`)
}
