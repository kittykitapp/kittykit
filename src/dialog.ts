import { phoneMode } from './platform'

interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const el = (id: string) => document.getElementById(id)!

// iPadOS can request desktop sites and identify as a touch-capable Mac.
// A setup link can open the dialog, but cannot override the device check.
const android = /Android/i.test(navigator.userAgent)
const appleMobile = !android && (/iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

function setupAppleSharing() {
  const template = el('appleSetup') as HTMLTemplateElement
  template.replaceWith(template.content)
  const prefix = el('shortcutPrefix') as HTMLInputElement
  const copy = el('copyPrefix')
  const manual = el('manualShortcut') as HTMLDetailsElement
  // Only copy the app address, excluding any incoming share.
  prefix.value = new URL(phoneMode ? './assets/share.html' : './', location.href).href + '#url='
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

export function setupInstall() {
  const install = el('install')
  const page = new URL(location.href)
  const openSetup = page.searchParams.get('setup') === 'ios'
  if (openSetup) {
    page.searchParams.delete('setup')
    history.replaceState(null, '', page)
  }
  const standalone = matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
  install.hidden = !!standalone && !appleMobile
  if (install.hidden) return

  const dialog = document.querySelector('dialog')!
  const close = el('close')
  const instructions = el('instructions')
  const installWeb = el('installWeb')
  const checkShortcut = appleMobile ? setupAppleSharing() : undefined
  const show = () => {
    dialog.showModal()
    close.focus()
    dialog.scrollTop = 0
    void checkShortcut?.()
  }
  install.onclick = show
  close.onclick = () => dialog.close()
  dialog.onclick = e => {
    const rect = dialog.getBoundingClientRect()
    if (e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right ||
      e.clientY < rect.top || e.clientY > rect.bottom)) dialog.close()
  }

  if (appleMobile) {
    el('installLabel').textContent = standalone ? 'Sharing' : 'Set up'
    el('dialogTitle').textContent = 'Set up KittyKat'
    instructions.hidden = !!standalone
    instructions.textContent = 'For a Home Screen icon, open Safari and tap Share → Add to Home Screen. Turn on Open as Web App and tap Add.'
    if (openSetup) show()
    return
  }

  const manualInstall = android
    ? 'In Chrome, tap ⋮ → Add to Home screen → Install. Open KittyKat once, then choose Share → KittyKat in your video app.'
    : 'Open the browser menu and choose Install app or Add to Home screen.'
  instructions.textContent = manualInstall
  let installEvent: InstallEvent | undefined
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    installEvent = e as InstallEvent
    instructions.hidden = !android
    if (android) instructions.textContent = 'After installing, open KittyKat once. Then choose Share → KittyKat in your video app.'
    installWeb.hidden = false
  })
  installWeb.onclick = async () => {
    if (installEvent) await installEvent.prompt()
    installEvent = undefined
    installWeb.hidden = true
    instructions.textContent = manualInstall
    instructions.hidden = false
  }
  window.addEventListener('appinstalled', () => {
    install.hidden = true
    dialog.close()
  })
}
