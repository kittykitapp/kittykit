// Build the looping share sticker from the geometry of KittyKit's mark.svg.
// Run with node scripts/share-gif.mjs. No renderer is shipped to the browser.
import sharp from 'sharp'

const size=320
const delays=[600,...Array(32).fill(60),240]
const bell=(x,center,radius)=>Math.abs(x-center)>=radius?0:Math.cos((x-center)*Math.PI/2/radius)**2
function frame(t){
  const wink=bell(t,12,4),peek=bell(t,22,7),hop=bell(t,10,6)
  const gaze=bell(t,16,10)
  const ear=bell(t,4,3)-.5*bell(t,7,2)
  const star=(x,y,n,phase)=>`<path transform="translate(${x} ${y}) scale(${n*(1+.45*Math.sin(t*Math.PI/16+phase))})" fill="#fffde1" d="M0-1Q.08-.09 .84 0Q.08 .09 0 1Q-.08 .09-.84 0Q-.08-.09 0-1"/>`
  const eye=(flip,shut)=>`<g transform="${flip?'translate(110 0) scale(-1 1)':''}">
    <g transform="translate(0 55) scale(1 ${1-shut}) translate(0 -55)">
      <path fill="#e8ff6a" d="M20 46Q41 46 46 63Q25 64 20 46"/>
      <g transform="translate(${34+(flip?-2:2)*gaze} ${55-1.3*gaze})">
        <ellipse rx="3.5" ry="7.4" fill="#21172b"/><circle cx="-1" cy="-3" r="1.3" fill="white"/>
      </g>
    </g>
    <path d="M23 55Q34 ${56-12*shut} 44 58" stroke="#eeff96" stroke-width="${shut*3}" fill="none" stroke-linecap="round"/>
  </g>`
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
      <path stroke="#fff8fa" stroke-width="3.5" fill="url(#fur)" paint-order="stroke" d="M10 52C9 37 ${3-ear*8} 0 ${14-ear*6} ${4+ear*5}L39 22Q55 18 71 22L96 4Q108 -1 100 52C112 103 -2 103 10 52Z"/>
      <path fill="#ff88c0" d="M19 35L${16-ear*5} ${15+ear*4}L32 28ZM91 35L94 15L78 28Z"/>
      <path fill="#926399" d="M37 23L47 40L44 21M49 21L55 41L61 21M66 21L63 40L73 23M10 48L23 56L10 55M100 48L87 56L100 55"/>
      ${eye(false,0)}${eye(true,wink)}
      <path d="M49 67Q55 64 61 67L55 73Z" fill="#ff9fca"/>
      <path d="M20 65L2 61M20 70L4 73M90 65L108 61M90 70L106 73" stroke="#302039" stroke-width="3" stroke-linecap="round"/>
      <path d="M47 74Q51 79 55 73Q59 79 63 74" stroke="#ffbad4" stroke-width="1.45" fill="none" stroke-linecap="round"/>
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
