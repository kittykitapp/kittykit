import { phoneMode } from './platform'

const el = (id: string) => document.getElementById(id)!

// iPadOS can request desktop sites and identify as a touch-capable Mac.
// A setup link can open the dialog, but cannot override the device check.
const android = /Android/i.test(navigator.userAgent)
export const appleMobile = !android && (/iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

export function setupAppleSharing() {
  const template = el('appleSetup') as HTMLTemplateElement
  template.replaceWith(template.content)
  const prefix = el('shortcutPrefix') as HTMLInputElement
  const copy = el('copyPrefix')
  const manual = el('manualShortcut') as HTMLDetailsElement
  // Only copy the app address, excluding any incoming share.
  prefix.value = new URL(phoneMode ? './assets/share.html' : './', document.baseURI).href + '#url='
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

  return async () => {
    const available = phoneMode && await fetch('./assets/KittyKat.shortcut', {
      method: 'HEAD', cache: 'no-store', redirect: 'error',
    }).then(response => response.ok && response.headers.get('content-type') === 'application/octet-stream')
      .catch(() => false)
    el('shortcutCheck').hidden = true
    el('signedShortcut').hidden = !available
    manual.open = !available
  }
}
