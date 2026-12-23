import { native } from './platform'

interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function setupInstall() {
  const install = document.getElementById('install')!
  install.hidden = !!native || matchMedia('(display-mode: standalone)').matches
  if (install.hidden) return

  const dialog = document.querySelector('dialog')!
  const close = document.getElementById('close')!
  const instructions = document.getElementById('instructions')!
  const installWeb = document.getElementById('installWeb')!
  let installEvent: InstallEvent | undefined

  instructions.textContent = /iPhone|iPad/.test(navigator.userAgent)
    ? 'In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App and tap Add.'
    : 'Open the browser menu and choose Install app or Add to Home screen.'
  install.onclick = () => { dialog.showModal(); close.focus() }
  close.onclick = () => dialog.close()
  dialog.onclick = e => {
    const rect = dialog.getBoundingClientRect()
    if (e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right ||
      e.clientY < rect.top || e.clientY > rect.bottom)) dialog.close()
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    installEvent = e as InstallEvent
    instructions.hidden = true
    installWeb.hidden = false
  })
  installWeb.onclick = async () => {
    if (installEvent) await installEvent.prompt()
    installEvent = undefined
    installWeb.hidden = true
    instructions.hidden = false
  }
  window.addEventListener('appinstalled', () => {
    install.hidden = true
    dialog.close()
  })
}
