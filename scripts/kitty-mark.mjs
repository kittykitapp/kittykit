// Original KittyKit mark, shared by the launch animation and the invite.
export const bell=(x,center,radius)=>Math.abs(x-center)>=radius?0:Math.cos((x-center)*Math.PI/2/radius)**2

export function face({ear,gaze,wink}){
  const eye=(flip,shut)=>`<g transform="${flip?'translate(110 0) scale(-1 1)':''}">
    <g transform="translate(0 55) scale(1 ${1-shut}) translate(0 -55)">
      <path fill="#e8ff6a" d="M20 46Q41 46 46 63Q25 64 20 46"/>
      <g transform="translate(${34+(flip?-2:2)*gaze} ${55-1.3*gaze})">
        <ellipse rx="3.5" ry="7.4" fill="#21172b"/><circle cx="-1" cy="-3" r="1.3" fill="white"/>
      </g>
    </g>
    <path d="M23 55Q34 ${56-12*shut} 44 58" stroke="#eeff96" stroke-width="${shut*3}" fill="none" stroke-linecap="round"/>
  </g>`
  return `
      <path stroke="#fff8fa" stroke-width="3.5" fill="url(#fur)" paint-order="stroke" d="M10 52C9 37 ${3-ear*8} 0 ${14-ear*6} ${4+ear*5}L39 22Q55 18 71 22L96 4Q108 -1 100 52C112 103 -2 103 10 52Z"/>
      <path fill="#ff88c0" d="M19 35L${16-ear*5} ${15+ear*4}L32 28ZM91 35L94 15L78 28Z"/>
      <path fill="#926399" d="M37 23L47 40L44 21M49 21L55 41L61 21M66 21L63 40L73 23M10 48L23 56L10 55M100 48L87 56L100 55"/>
      ${eye(false,0)}${eye(true,wink)}
      <path d="M49 67Q55 64 61 67L55 73Z" fill="#ff9fca"/>
      <path d="M20 65L2 61M20 70L4 73M90 65L108 61M90 70L106 73" stroke="#302039" stroke-width="3" stroke-linecap="round"/>
      <path d="M47 74Q51 79 55 73Q59 79 63 74" stroke="#ffbad4" stroke-width="1.45" fill="none" stroke-linecap="round"/>
  `
}

export const fills=`<defs>
  <linearGradient id="fur" x2=".15" y2="1">
    <stop stop-color="#683c80"/><stop offset=".56" stop-color="#291832"/><stop offset="1" stop-color="#552463"/>
  </linearGradient>
  <linearGradient id="sky" x2=".13" y2="1">
    <stop stop-color="#969efa"/><stop offset=".52" stop-color="#c5cef6"/><stop offset="1" stop-color="#ffaddb"/>
  </linearGradient>
  <radialGradient id="halo">
    <stop stop-color="#f7ff53"/><stop offset=".63" stop-color="#faff9a"/><stop offset="1" stop-color="#feffbd" stop-opacity="0"/>
  </radialGradient>
</defs>`
