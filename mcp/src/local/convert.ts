import { fileURLToPath } from 'node:url'
import { extname, resolve, sep } from 'node:path'
import { realpath } from 'node:fs/promises'
import { chromium, type Page } from 'playwright'

const root = fileURLToPath(new URL('../../../dist/', import.meta.url))
export const origin = 'http://localhost'
export const exportsList = ['jpeg','webp','png','mp3','mp4','compress','text','split','page-png'] as const
export type ExportFormat = typeof exportsList[number]

// Run the built app in a fresh browser. All requests are intercepted and the
// only permitted reads are static app assets. No local HTTP server is started.
export async function withApp<T>(signal: AbortSignal, action:(page:Page)=>Promise<T>) {
  const base = await realpath(root)
  // Hosted Actions runners use Playwright's standard launch for the
  // repository's generated fixtures. Regular Linux conversions need a sandbox.
  const fixtures=process.env.GITHUB_ACTIONS==='true' && process.env.KITTYKIT_TEST_FIXTURES==='1'
  const browser = await chromium.launch({ chromiumSandbox: process.platform === 'linux' && !fixtures })
    .catch(error=>{
      if(fixtures)console.error('Fixture browser failed to launch',error)
      throw error
    })
  const stop = () => { void browser.close().catch(() => {}) }
  signal.addEventListener('abort', stop, { once:true })
  try {
    signal.throwIfAborted()
    const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' })
    await page.context().route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || route.request().method() !== 'GET') return route.abort()
      const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      const file = await realpath(resolve(base, path)).catch(() => '')
      if (!file.startsWith(base + sep)) return route.abort()
      await route.fulfill({ path: file })
    })
    await page.context().routeWebSocket('**/*', socket=>socket.close())
    return await action(page)
  } finally {
    signal.removeEventListener('abort', stop)
    await browser.close()
  }
}

export async function convert(input: string, format: ExportFormat, output: string, signal: AbortSignal) {
  return withApp(signal, async page=>{
    await page.goto(origin)
    await page.locator('#picker').setInputFiles(input)
    await page.waitForSelector('#download[href]')
    const option = page.locator('#formatOptions [data-value="' + format + '"]')
    await page.waitForSelector('#formatOptions [role=option], #compressFile:not([hidden])', { state:'attached', timeout:15000 })
    if (!await option.count()) throw Error()
    const original = await page.locator('#download').getAttribute('href')
    await page.locator('#format').click()
    await option.click()
    await page.waitForSelector('#download[href]', { timeout: 290000 })
    const selected = await option.getAttribute('aria-selected')
    const result = page.locator('#download')
    if (selected !== 'true' || original === await result.getAttribute('href')) throw Error()
    const [file] = await Promise.all([page.waitForEvent('download'), result.click()])
    const ext = extname(file.suggestedFilename()).slice(1).toLowerCase()
    if (!/^(jpe?g|webp|png|mp3|mp4|pdf|txt|zip)$/.test(ext)) throw Error()
    if ((ext==='zip') !== (format==='split')) throw Error()
    await file.saveAs(output)
    return ext
  })
}
