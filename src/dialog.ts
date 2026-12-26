const el = (id: string) => document.getElementById(id)!

// iPadOS can request desktop sites and identify as a touch-capable Mac.
// A setup link can open the dialog, but cannot override the device check.
const ua = navigator.userAgent
const hints = (navigator as Navigator & {userAgentData?: {platform?: string}}).userAgentData
const platform = hints?.platform || navigator.platform
const android = /Android/i.test(ua) || platform === 'Android'
const ios = /iPhone|iPad|iPod/i.test(ua) || platform === 'iOS'
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const device = android ? 'android' : ios ? 'ios' : 'desktop'

export function setupInstructions() {
  if(location.protocol==='file:')return 'Bookmark this file to open KittyKit again. Press '+(/Mac/.test(platform)?'⌘D':'Ctrl+D')+'.'
  if (device === 'ios') {
    return 'On iPhone or iPad, open KittyKit in Safari. Tap Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.'
  }
  if (device === 'android') {
    return 'In Chrome, tap ⋮ → Add to Home screen → Install. Open KittyKit once, then use Share → KittyKit from a video app.'
  }
  if(/Mac/.test(platform)&&/Safari/.test(ua)&&!/Chrome|Edg/.test(ua))return 'In Safari, choose File → Add to Dock, then click Add.'
  if(/Edg\//.test(ua))return 'In Edge, open the menu, choose Apps, then install KittyKit.'
  if(/Chrome\//.test(ua))return 'In Chrome, open the menu and choose Cast, save, and share → Create shortcut. Name it KittyKit and click Create.'
  return 'Bookmark KittyKit with '+(/Mac/.test(platform)?'⌘D':'Ctrl+D')+' or drag the address to your desktop to save a shortcut.'
}

export function setupAppleSharing() {
  const template = el('appleSetup') as HTMLTemplateElement
  template.replaceWith(template.content)
  const prefix = el('shortcutPrefix') as HTMLInputElement
  const copy = el('copyPrefix')
  const manual = el('manualShortcut') as HTMLDetailsElement
  // Only copy the app address, excluding any incoming share.
  prefix.value = new URL('./', document.baseURI).href + '#url='
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(prefix.value)
      copy.textContent = 'Copied'
    } catch {
      prefix.focus()
      prefix.select()
      copy.textContent = 'Select and copy the address'
    }
  }

  const signed = el('signedShortcut')
  const download = signed.querySelector('a')!
  return async () => {
    // A signed workflow points to one HTTPS site. Never offer a copy for a retired tunnel.
    const hosted = location.protocol === 'https:' && !location.port
    const path = '/shortcuts/' + location.hostname + '/Send-to-KittyKit.shortcut'
    const available = hosted && await fetch(path, {
      method: 'HEAD', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
    }).then(response => response.ok && response.headers.get('content-type')?.split(';')[0] === 'application/octet-stream')
      .catch(() => false)
    if (available) download.href = path
    el('shortcutCheck').hidden = true
    signed.hidden = !available
    manual.open = !available
  }
}
