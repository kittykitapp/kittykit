// Build the looping share sticker from the geometry of KittyKit's mark.svg.
// Run with node scripts/share-gif.mjs. No renderer is shipped to the browser.
import sharp from 'sharp'
import {bell,face} from './kitty-mark.mjs'

const size=320
const delays=[600,...Array(32).fill(60),240]
function frame(t){
  const wink=bell(t,12,4),peek=bell(t,22,7),hop=bell(t,10,6)
  const gaze=bell(t,16,10)
  const ear=bell(t,4,3)-.5*bell(t,7,2)
  const star=(x,y,n,phase)=>`<path transform="translate(${x} ${y}) scale(${n*(1+.45*Math.sin(t*Math.PI/16+phase))})" fill="#fffde1" d="M0-1Q.08-.09 .84 0Q.08 .09 0 1Q-.08 .09-.84 0Q-.08-.09 0-1"/>`
  const paw=x=>`<g transform="translate(${x} ${220-3*hop})">
    <path fill="url(#fur)" stroke="#251a32" stroke-width="3" d="M-18 0C-18-28 18-28 18 0C18 19-18 19-18 0Z"/>
    <path d="M-6 10L-6 2M6 10L6 2" stroke="#21182b" stroke-width="2.6" stroke-linecap="round"/>
  </g>`
  const heart=bell(t,15,8),lift=(t-15)*5
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 320 320">
    <defs>
      <linearGradient id="sky" x2=".23" y2="1"><stop stop-color="#a4b6fa"/><stop offset=".53" stop-color="#d8d8ff"/><stop offset="1" stop-color="#ffbedc"/></linearGradient>
      <radialGradient id="halo"><stop stop-color="#faff72"/><stop offset=".64" stop-color="#fffba6"/><stop offset="1" stop-color="#fff8d6" stop-opacity="0"/></radialGradient>
      <linearGradient id="fur" x2=".2" y2="1"><stop stop-color="#6b4178"/><stop offset=".65" stop-color="#2c203a"/><stop offset="1" stop-color="#462443"/></linearGradient>
    </defs>
    <rect width="320" height="320" fill="url(#sky)"/>
    <ellipse cx="160" cy="145" rx="161" ry="160" fill="url(#halo)"/>
    ${star(36,58,16,0)}${star(53,84,7,2)}${star(269,107,10,4)}${star(293,217,17,1)}${star(19,194,9,3)}
    <g transform="translate(160 ${145-hop*13+5*peek}) rotate(${-8*hop+4*peek}) scale(2.06) translate(-55 -55)">
      ${face({ear,gaze,wink})}
    </g>
    <g transform="translate(${268+lift*.48} ${70-lift}) rotate(14) scale(${heart})">
      <path fill="#ff378e" stroke="#fff7ec" stroke-width="3" d="M0 24C-6 16-32 3-24-14Q-13-30 0-14Q13-30 24-14C32 3 6 16 0 24Z"/>
      <path stroke="white" d="M-17-8Q-16-12-13-12" fill="none" stroke-width="4" stroke-linecap="round"/>
    </g>
    <rect x="38" y="220" width="244" height="67" rx="33.5" fill="#271c33" stroke="#fff7fc" stroke-width="4"/>
    <text x="160" y="266" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="36" letter-spacing="-1.2" fill="#f8f4ff">kittykit<tspan fill="#ff87c7">.app</tspan></text>
    ${paw(98)}${paw(222)}
  </svg>`
}
const frames=[]
for(let t=0;t<delays.length;t++)frames.push(await sharp(Buffer.from(frame(t))).removeAlpha().raw().toBuffer())
const raw={width:size,height:size*frames.length,channels:3,pageHeight:size}
await sharp(Buffer.concat(frames),{raw}).gif({loop:0,delay:delays,colours:128,dither:0,effort:8,interFrameMaxError:6}).toFile('public/art/kittykit.gif')
