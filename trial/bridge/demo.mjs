// Build a static, second-origin clip sender. No proxy, external media or sound.
import {copyFile,readFile,writeFile,mkdir} from 'node:fs/promises'
import sharp from 'sharp'
import createCore from '@ffmpeg/core'
const out='output/edge/clip/'
await mkdir(out,{recursive:true})
const parent='https://handoff.kittykit-direct-trial.pages.dev'
await copyFile('trial/bridge/partner.mjs',out+'partner.mjs')
await writeFile(out+'index.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>KittyKit clip sender</title><p>This demo sends one silent clip to the KittyKit preview.</p><script type="module" src="./clip.mjs"></script></html>')
await writeFile(out+'clip.mjs',`import {connect} from './partner.mjs'
connect('${parent}',async (link,signal)=>{
  if(link!==location.origin+'/watch/kitty')throw Error()
  const r=await fetch('/kitty.mp4',{credentials:'omit',redirect:'error',signal})
  if(!r.ok)throw Error()
  return r.blob()
})
`)
await writeFile(out+'_headers',`/*
  X-Robots-Tag: noindex
  Content-Security-Policy: default-src 'none'; frame-ancestors ${parent}; script-src 'self'; connect-src 'self'; base-uri 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
`)
const wasmBinary=await readFile(new URL(import.meta.resolve('@ffmpeg/core/wasm')))
globalThis.self={location:{href:import.meta.url}}
const core=await createCore({wasmBinary})
const mark=(await readFile('public/art/mark.svg','utf8')).replace(/<\/?svg[^>]*>/g,'')
const width=640,height=360,frames=96
for(let i=0;i<frames;i++){
  const t=i/frames*2*Math.PI
  const dots=Array.from({length:38},(_,j)=>{
    const s=1.4+2.3*(1+Math.sin(j+t*2))
    return '<path transform="translate('+((j*179+28)%621+8)+' '+((j*263+31)%344+8)+') scale('+s+')" fill="'+['#ffffff','#ff8fcb','#e4ff84'][j%3]+'" d="M0 -1 Q.1 0 1 0 Q0 0 0 1 Q0 0 -1 0 Q0 0 0 -1Z"/>'
  }).join('')
  const orbit=a=>`translate(${320+205*Math.cos(a)} ${180+54*Math.sin(a)-43*Math.cos(a)})`
  const ball=`<g transform="${orbit(t)}"><circle r="20" fill="url(#ball)"/><path d="M-14 -13Q0 4 16 9M-18 -5Q-8 7 12 14M7 -18Q-11 -12 -18 6" fill="none" stroke="#fffc9d" stroke-width="3"/></g>`
  const art=`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
    <defs><radialGradient id="sky"><stop stop-color="#8456a2"/><stop offset="1" stop-color="#2a1e48"/></radialGradient>
    <radialGradient id="ball" cx="30%" cy="20%" r="90%"><stop stop-color="#fbffce"/><stop offset=".5" stop-color="#d5ff29"/><stop offset="1" stop-color="#91b813"/></radialGradient></defs>
    <rect width="640" height="360" fill="url(#sky)"/>${dots}
    <ellipse transform="rotate(-12 320 180)" cx="320" cy="180" rx="210" ry="53" fill="none" stroke="#ff9feb" stroke-opacity=".6" stroke-width="2" stroke-dasharray="4 8"/>
    ${Math.sin(t)<0?ball:''}
    <g transform="translate(${320+20*Math.cos(t)} ${173-16*Math.cos(2*t)}) rotate(${10*Math.cos(t)}) scale(2.25) translate(-55 -48)">${mark}</g>
    ${Math.sin(t)>=0?ball:''}
  </svg>`
  core.FS.writeFile('frame'+i+'.png',await sharp(Buffer.from(art)).png().toBuffer())
}
core.exec('-v','error','-framerate','24','-i','frame%d.png','-an','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart','kitty.mp4')
if(core.ret!==0)throw Error('Failed to prepare demo clip')
const bytes=core.FS.readFile('kitty.mp4')
await writeFile(out+'kitty.mp4',bytes)
console.log('Built 4-second silent MP4',bytes.length,'bytes')
