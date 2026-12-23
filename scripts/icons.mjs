import sharp from 'sharp'
import { readFile } from 'node:fs/promises'

const art = await readFile('public/assets/kittykat.svg', 'utf8')
const head = art.replace(/<svg [^>]+>/, '<g shape-rendering="crispEdges">').replace('</svg>', '</g>')
for (const [name, size, canvas] of [['192', 192, 40], ['512', 512, 40], ['maskable', 512, 52]]) {
  const svg = `<svg width="${size}" height="${size}" viewBox="0 0 ${canvas} ${canvas}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#56205e" rx="${name === 'maskable' ? 0 : 9}"/>
    <g transform="translate(${canvas / 2 - 16} ${canvas / 2 - 13})">${head}</g>
  </svg>`
  await sharp(Buffer.from(svg)).png().toFile(`public/icon-kittykat-${name}.png`)
}
