// Treat a submitted page as data. Never insert its nodes into the app or run its scripts.
export type Candidate = {url: URL; label?: string}
type Lookup = {kind: 'commons' | 'mastodon'; url: URL; id: string}

// Ask the publisher's public API directly, without forwarding the user's share URL.
export function lookupFor(page: URL): Lookup | undefined {
  if (page.protocol !== 'https:' || page.port || page.username || page.password) return
  if (page.hostname === 'commons.wikimedia.org' && page.pathname.startsWith('/wiki/File:')) {
    let id: string
    try { id = decodeURIComponent(page.pathname.slice(6)) } catch { return }
    if (id.includes('|')) return
    const url = new URL('/w/api.php', page)
    url.search = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', origin: '*',
      prop: 'imageinfo', iiprop: 'url', titles: id, redirects: '1',
    }).toString()
    return { kind: 'commons', url, id }
  }
  const status = page.pathname.match(/^\/@[\w.-]+(?:@[\w.-]+)?\/(\d{8,24})\/?$/)
  if (status) {
    const id = status[1]
    return { kind: 'mastodon', url: new URL('/api/v1/statuses/' + id, page), id }
  }
}

export function address(value: unknown, base: URL, source: URL): URL | undefined {
  if (typeof value !== 'string' || !value.trim() || value.length > 16384) return
  let url: URL
  try { url = new URL(value, base) } catch { return }
  url.hash = ''
  if (url.username || url.password || url.href === source.href) return
  if (url.origin === source.origin && /^https?:$/.test(url.protocol)) return url
  // No page-directed probes of local addresses or switches to insecure HTTP.
  const host = url.hostname.replace(/\.$/, '')
  if (url.protocol !== 'https:' || url.port || !host.includes('.') ||
      /^[\d.]+$/.test(host) || /\.(local|localhost|internal|lan|home|arpa)$/.test(host)) return
  return url
}

function collect(source: URL) {
  const found = new Map<string, Candidate>()
  return {
    add(value: unknown, base = source) {
      if (found.size >= 24) return
      const url = address(value, base, source)
      if (!url || /\.(?:html?|mpd|svgz?)$/i.test(url.pathname) || found.has(url.href)) return
      found.set(url.href, {url})
    },
    list: () => Array.from(found.values()),
  }
}

export function fromLookup(lookup: Lookup, data: string) {
  const files = collect(lookup.url)
  let json
  try { json = JSON.parse(data) } catch { return [] }
  if (lookup.kind === 'commons') {
    const url = json?.query?.pages?.[0]?.imageinfo?.[0]?.url
    if (typeof url === 'string' && url.startsWith('https://upload.wikimedia.org/')) files.add(url)
  } else if (json?.id === lookup.id && json.visibility === 'public' && Array.isArray(json.media_attachments)) {
    for (const item of json.media_attachments) {
      if (['video', 'audio', 'image', 'gifv'].includes(item?.type)) files.add(item.url)
    }
  }
  return files.list()
}

export function discover(html: string, source: URL, jsonOnly = false): Candidate[] {
  const files = collect(source)
  const template = document.createElement('template')
  if (!jsonOnly) template.innerHTML = html
  const root = template.content
  const base = address(root.querySelector('base[href]')?.getAttribute('href'), source, source) ?? source
  const selectors='video[src], audio[src], video > source[src], audio > source[src], a[download][href], link[rel~="enclosure"][href]'
  for (const item of root.querySelectorAll(selectors)) {
    if (!/text\/html/i.test(item.getAttribute('type') || '')) {
      files.add(item.getAttribute('href') ?? item.getAttribute('src'), base)
    }
  }
  // Only explicit PDF embeds. Do not load the viewer or follow its query string.
  for(const item of root.querySelectorAll('embed[src],object[data],iframe[src],link[type="application/pdf" i][href]')){
    const url=address(item.getAttribute('data')??item.getAttribute('src')??item.getAttribute('href'),base,source)
    if(url && (/\.pdf$/i.test(url.pathname) || item.getAttribute('type')?.toLowerCase()==='application/pdf'))files.add(url.href)
  }
  for (const meta of root.querySelectorAll('meta[content]')) {
    const key = meta.getAttribute('property') || meta.getAttribute('name') || ''
    if (/^(og:(video|audio)(:url|:secure_url)?|twitter:player:stream|citation_pdf_url)$/i.test(key)) {
      files.add(meta.getAttribute('content'), base)
    }
  }
  // Skip poster art, logos, thumbnailUrl, embedUrl and player iframes.
  function structured(text: string) {
    let json
    try { json = JSON.parse(text) } catch { return }
    const pending = [json]
    for (let i = 0; pending.length && i < 4096; i++) {
      const obj = pending.pop()
      if (!obj || typeof obj !== 'object') continue
      const types = [obj['@type']].flat()
      const allowed=/^(?:https?:\/\/schema\.org\/)?(VideoObject|AudioObject|MediaObject|DataDownload|DigitalDocument|SoftwareSourceCode|DocumentObject|ImageObject)$/i
      if (types.some(t => typeof t === 'string' && allowed.test(t))) {
        for (const value of [obj.contentUrl].flat()) files.add(value, base)
      }
      for (const [key,value] of Object.entries(obj)) {
        if(/^(?:thumbnail|logo|icon|avatar|author|publisher|thumbnailUrl|creator|image)$/i.test(key))continue
        if (pending.length >= 4096) break
        if (value && typeof value === 'object') pending.push(value)
      }
    }
  }
  if (jsonOnly) structured(html)
  for (const item of root.querySelectorAll('script[type="application/ld+json" i]')) structured(item.textContent || '')
  // Plain links are weaker signals than sources declared by a player or publisher.
  if (!files.list().length) {
    for (const item of root.querySelectorAll('a[href], link[rel="enclosure"][href]')) {
      const href = item.getAttribute('href')!
      if (/text\/html/i.test(item.getAttribute('type') || '')) continue
      const url = address(href, base, source)
      if (url && /\.(mp[34]|m4[av]|web[mp]|m3u8|wav|flac|ogg|mov|mkv|aac|jpe?g|avif|png|gif|pdf|zip|epub|docx?|xlsx?|pptx?|txt|csv|tsv|md|7z|rar|gz|tar|bz2|xz|iso|parquet)$/i.test(url.pathname)) {
        files.add(url.href)
      }
    }
  }
  return files.list()
}
