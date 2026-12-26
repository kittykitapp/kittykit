const version = 'kittykat-static-__VERSION__'
const assets = __FILES__
const root = self.registration.scope
const receive = new URL('receive', root).href
const index = new URL('index.html', root).href
const cached = new Set(assets.map(path => new URL(path, root).href))
// Cache speech tools after the first transcription, never on app installation.
const optional = url => /\/assets\/(?:whisper-node|speech\.worker)-/.test(url)
const local = ['127.0.0.1','localhost'].includes(self.location.hostname)

self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(version)
    await cache.addAll([...cached].filter(url=>!optional(url)).map(url => new Request(url, { cache: 'reload', priority: 'low' })))
    // A second local review tab should not keep the old home page active.
    if(local)await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      // Retire caches left on devices by the original prototype.
      const obsolete = key.startsWith('riff-static-') || key === 'riff-inbox'
      if (obsolete || (key.startsWith('kittykat-static-') && key !== version)) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

// Only a random token goes in the navigation. The app reads the share once
// and prepares the preview. Shared files stay on the device.
async function acceptShare(request) {
  const target = new URL(root)
  try {
    const fields = await request.formData()
    // Some share senders include an empty file part alongside a caption.
    const file = fields.getAll('media').find(item => item instanceof File && (item.name || item.size))
    const body = file instanceof File ? file : JSON.stringify(
      ['url', 'text', 'title'].map(field => String(fields.get(field) || '').slice(0, 16384)))
    const headers = { 'X-KittyKat-Time': String(Date.now()) }
    if (file instanceof File) headers['X-KittyKat-File'] = encodeURIComponent(file.name || 'Shared media')
    const cache = await caches.open('kittykat-inbox')
    const id = crypto.randomUUID()
    await cache.put(new URL('inbox/' + id, root), new Response(body, { headers }))
    target.searchParams.set('share', id)
  } catch {
    target.searchParams.set('share', 'failed')
  }
  return Response.redirect(target.href, 303)
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method === 'POST' && request.url === receive) {
    event.respondWith(acceptShare(request))
    return
  }
  if (request.method !== 'GET' || request.cache === 'no-store') return
  const url = new URL(request.url)
  url.search = ''
  const clean = url.href.replace(/\.html$/, '')
  const asset = url.href === index ? root : request.mode === 'navigate' && cached.has(clean) ? clean : url.href
  if (!cached.has(asset)) return
  if (optional(asset)) {
    event.respondWith((async()=>{
      const cache=await caches.open(version)
      const hit=await cache.match(asset)
      if(hit)return hit
      const response=await fetch(request)
      if(response.ok)await cache.put(asset,response.clone()).catch(()=>{})
      return response
    })())
    return
  }
  if (local && asset === root && request.mode === 'navigate') {
    // A local rebuild can change the router while an older worker still
    // controls this tab. Request only the clean shell, never share parameters.
    event.respondWith((async () => {
      const page = await fetch(root, {cache:'no-store', referrerPolicy:'no-referrer'}).catch(() => null)
      if (page?.ok) return page
      return (await (await caches.open(version)).match(root)) || page || Response.error()
    })())
    return
  }
  event.respondWith(caches.open(version).then(async cache => (await cache.match(asset)) || fetch(request)))
})
