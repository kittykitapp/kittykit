# KittyKit

KittyKit previews and converts files in the browser. It runs on static hosting without a media server, proxy, laptop API or third-party downloader. Install dependencies with `npm ci`, build with `npm run build`, and preview `dist/` with `npm start`. Use HTTPS for hosting or localhost for development.

![KittyKit desktop](docs/desktop.png)

[Phone layout](docs/mobile.png) · [Download dialog](docs/preview.png)

## Files and links

Paste a link or tap **+** to pick a local file. In the preview, choose a format and tap **Download**. The original is available immediately for browser-supported files. Selecting a different format starts the conversion on this device. Selecting another option or closing the preview stops the current conversion. Images use Canvas. JPEG uses a white background for transparent pixels and image exports flatten animations. Audio and video use the bundled FFmpeg.wasm worker. Smaller MP4 sizes depend on source resolution.

### What the browser can read

- Direct files and supported pages must allow the browser to read their responses. The browser contacts the publisher and its file hosts directly without sending cookies or a referrer. Those hosts still see the visitor’s network address. KittyKit never posts links or files to a downloader service.
- Pages up to 2 MiB are parsed in a detached template. The app checks media elements, download links, Open Graph audio and video, JSON-LD media content URLs and direct media anchors. It does not run page scripts or follow nested player pages. It ignores poster images and social preview cards. When a page lists several files, choose one before the browser requests its contents.
- [Wikimedia Commons file pages](https://commons.wikimedia.org/wiki/File:Example.jpg) use [MediaWiki image information](https://www.mediawiki.org/wiki/API:Imageinfo) and the original on Wikimedia’s upload host. Public Mastodon-style post URLs use the instance’s [status endpoint](https://docs.joinmastodon.org/methods/statuses/#get). The instance must expose the attachment and permit cross-origin browser access.
- For [HLS](https://www.rfc-editor.org/rfc/rfc8216) the app handles completed, unencrypted MPEG-TS and fragmented MP4 playlists with combined tracks. It offers a choice of variants and fetches up to 1,024 parts from the chosen playlist’s origin, without redirects. Live streams, encrypted media, separate audio playlists, byte ranges, discontinuities and DASH are unsupported.
- A public watch page may play normally while [browser rules](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) prevent a different site from reading it. KittyKit tries recognized post URLs without a hostname ban. It does not promise full downloads from YouTube, Instagram, TikTok or Spotify. A local service worker or WebAssembly module still uses browser networking.

- **Share Kitty** sends only `https://kittykit.app/`. The public domain needs to serve this build before that link will work for recipients.
- The counter measures verified links in the current browser. It cannot measure unique people or confirm saves.
- Limit inputs and exports to 256 MiB. Available memory varies by device. Keep the app open until exports finish. Close the preview to stop pending work and release object URLs. Save only content you have permission to use.

## Sharing

Install from Android Chrome, launch once online, then share a file or compatible link from another app. The service worker reads one shared file through the local multipart inbox. On iPhone and iPad, **Add Shortcut** includes manual instructions for sending links with Apple Shortcuts via a URL fragment. The fragment stays out of HTTP requests. On desktop, use the browser install prompt or the instructions shown for that browser.

## Browser tests

Run `npx playwright install chromium` and `npm run test:web`. The suite serves identical public bytes with and without cross-origin permission. It uses generated two-part video streams, simulated provider responses and an inert page with tracking traps to test discovery, selection, cancellation and rejection. It also checks offline conversion, a JPEG download, the iOS setup screen and an Android-style POST. No third-party site or physical phone is required.

## Optional analytics

Set `VITE_GA4_ID` to your GA4 web stream measurement ID in `.env.local` and rebuild. Without an ID analytics stays disabled. With an ID, visitors can allow or disable analytics from Privacy. Only after opt-in does the app load the Google tag in a dedicated document. Disable enhanced measurement in the web stream if you only want the explicit events below.

Events include page_view, link_submit, link_ready, open_error, preview_open, export_ready, export_error, save_tap, file_tap, share_tap and shortcut_tap. Taps describe intent. The app cannot confirm that a browser download completed. The event payload excludes entered addresses, media, file names, errors and the page query. Google can receive browser and connection metadata, including the host. Verify the production stream in GA4 Realtime before relying on reports.

[Component notices](public/licenses/NOTICES.txt) · [Artwork and icons](docs/artwork.md)
