// Rebuild the installed app's moving logo and matching adaptive icon.
// Run with node scripts/launch-art.mjs. Rendering stays out of the app.
import sharp from 'sharp'
import {bell,face,fills} from './kitty-mark.mjs'

function kitten(t){
  // Prick an ear, wink, then glance up at the heart as it floats away.
  const hop=bell(t,6,6)-.3*bell(t,13,3)
  const glance=bell(t,15,9)
  const features=face({ear:bell(t,3,3)-.55*bell(t,8,3),wink:Math.min(1,1.5*bell(t,8,4)),gaze:glance})
  return `<g transform="translate(160 ${139-hop*10+glance*4}) rotate(${-7*hop+4*glance}) scale(2.1) translate(-55 -55)">${features}</g>`
}
const image=(width,height,view,art)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${view}">${fills}${art}</svg>`)
// Keep the ears and whiskers inside the central 80% circle on round launchers.
const badge=image(512,512,'0 0 320 320',`
  <path fill="url(#sky)" d="M0 0h320v320H0z"/>
  <circle cx="160" cy="160" r="162" fill="url(#halo)"/>
  <g transform="translate(160 160) scale(.90) translate(-160 -122)">${kitten(0)}</g>`)
await sharp(badge).png({palette:true,colours:256,dither:.35}).toFile('public/art/kitty-maskable.png')

function sticker(t){
  const pop=bell(t,12,10),lift=(t-12)*4
  const star=(x,y,r,delay)=>`<path transform="translate(${x} ${y}) scale(${r*(.54+.46*Math.cos(t*Math.PI/14+delay))})" fill="#fffde4" d="M0-1Q.1-.1 .78 0Q.1 .1 0 1Q-.1 .1-.78 0Q-.1-.1 0-1"/>`
  return `${star(40,64,15,0)}${star(25,85,7,1)}${star(279,185,18,3)}${star(56,194,10,5)}
    ${kitten(t)}
    <g transform="translate(${276+lift*.42} ${63-lift}) rotate(14) scale(${pop})">
      <path fill="#ff4199" stroke="#fff7ef" stroke-width="3" d="M0 23C-6 16-32 3-24-14Q-13-30 0-14Q13-30 24-14C32 3 6 16 0 23Z"/>
      <path stroke="#fff" d="M-17-8Q-16-12-13-12" fill="none" stroke-width="4" stroke-linecap="round"/>
    </g>`
}
const width=400,height=280
const delays=[...Array(28).fill(40),240]
const frames=[]
for(let t=0;t<delays.length;t++){
  const svg=image(width,height,'0 0 320 224',sticker(t))
  frames.push(await sharp(svg).ensureAlpha().raw().toBuffer())
}
const raw={width,height:height*frames.length,channels:4,pageHeight:height}
await sharp(Buffer.concat(frames),{raw}).gif({
  loop:0,delay:delays,colours:64,dither:0,effort:9,interFrameMaxError:5,
}).toFile('public/art/kitty-launch.gif')
