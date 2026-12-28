import {chromium,firefox,webkit} from 'playwright'

// Only the Web Audio and progressive playback suites are split across hosts.
// Keep the entire browser matrix for local runs, including on Linux.
const groups=new Map([
  ['all',[chromium,webkit,firefox]],
  ['webkit',[webkit]],
  ['chromium-firefox',[chromium,firefox]],
])
export const mediaBrowsers=groups.get(process.env.KITTY_MEDIA_BROWSERS ?? 'all')
if(!mediaBrowsers)throw Error('Unknown KITTY_MEDIA_BROWSERS group')
