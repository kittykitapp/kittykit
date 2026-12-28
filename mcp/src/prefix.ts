// The document contains no user input. Recover the exact spelling in the browser,
// including the fragment, which never reaches the Worker. Don't load subresources
// or pass the outer path on as a referrer.
const handoff = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="referrer" content="no-referrer"><title>Open in KittyKit</title>
<script>location.replace('/send#fetch='+encodeURIComponent(location.href.slice(location.origin.length+1)))</script>
<noscript>Enable JavaScript to preview this link in KittyKit.</noscript></html>`

export function prefixPage(method: string): Response {
  const headers = {
    'Cache-Control': 'private, no-store',
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Content-Type-Options': 'nosniff',
  }
  if (method === 'GET' || method === 'HEAD') {
    return new Response(method === 'GET' ? handoff : null, { headers })
  }
  return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } })
}
