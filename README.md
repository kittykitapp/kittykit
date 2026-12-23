# KittyKit

KittyKit previews and converts files in the browser. It runs without a hosted media service. Use Node 22.13+ and run `npm ci`, `npm run build`, then `npm start`. The local JavaScript process serves the built app and its shared counter on [localhost](http://127.0.0.1:8790/). Use [the review URL](http://localhost:8790/preview/) to see the latest local build on refresh without installing an offline worker. The files in `dist/` also work on static HTTPS hosting without the counter.

![KittyKit desktop](docs/desktop.png)

[Phone layout](docs/mobile.png) · [Download page](docs/preview.png) · [Vertical video](docs/portrait.png) · [Details](docs/details.png) · [ZIP reader](docs/zip.png) · [On-device app recommendation](docs/on-device.md)

## Files and links

Paste a link or tap **+** to pick a local file. The separate `#/download` page holds file data in memory. Tap the file size to see the selected download’s filename, format, byte count and available media or document details. Videos keep their aspect ratio and have play, seek, mute and fullscreen controls. **Paste Another Link** releases the preview and focuses the empty field. Reloading returns home. Choose an available format and tap **Download**. The original is available immediately for browser-supported files. Selecting a different format starts the conversion on this device. Selecting another option or closing the preview stops the current conversion. Images use Canvas. JPEG uses a white background for transparent pixels and image exports flatten animations. Audio and video use the bundled FFmpeg.wasm worker. Smaller MP4 sizes depend on source resolution.

PDF.js reads the local file in ranges and renders one page at a time for PDFs up to 256 MiB. The reader supports page jumps, 2× zoom and expansion. ZIP previews search the first 10,000 entries and render 40 at a time, without extracting them. ZIP directory reads above 16 MiB are rejected. Long paths are shortened in the index. Text previews show the first 96 KiB as inert text. Other files and documents that cannot be previewed retain their original download. Local processing does not establish that a file is safe to open.

### What the browser can read

- Direct files and supported pages must allow the browser to read their responses. The browser contacts the publisher and its file hosts directly without sending cookies or a referrer. Those hosts still see the visitor’s network address. KittyKit never posts links or files to a downloader service.
- Pages up to 2 MiB are parsed in a detached template. The app checks media elements, download links, Open Graph audio and video, JSON-LD media content URLs and direct media anchors. It does not run page scripts or follow nested player pages. It ignores poster images and social preview cards. When a page lists several files, choose one before the browser requests its contents.
- [Wikimedia Commons file pages](https://commons.wikimedia.org/wiki/File:Example.jpg) use [MediaWiki image information](https://www.mediawiki.org/wiki/API:Imageinfo) and the original on Wikimedia’s upload host. Public Mastodon-style post URLs use the instance’s [status endpoint](https://docs.joinmastodon.org/methods/statuses/#get). The instance must expose the attachment and permit cross-origin browser access.
- For [HLS](https://www.rfc-editor.org/rfc/rfc8216) the app handles completed, unencrypted MPEG-TS and fragmented MP4 playlists with combined tracks. It offers a choice of variants and fetches up to 1,024 parts from the chosen playlist’s origin, without redirects. Live streams, encrypted media, separate audio playlists, byte ranges, discontinuities and DASH are unsupported.
- A public watch page may play normally while [browser rules](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) prevent a different site from reading it. KittyKit tries recognized post URLs without a hostname ban. It does not promise full downloads from YouTube, Instagram, TikTok or Spotify. A local service worker or WebAssembly module still uses browser networking.

- **Share Kitty** sends only `https://kittykit.app/`. The public domain needs to serve this build before that link will work for recipients.
- URL downloads and conversions have a 256 MiB limit. Large local files can still be selected and saved. Available memory varies by device. Keep the app open until exports finish. Go back to stop pending work and release object URLs. Save only content you have permission to use.

## Live count

Browsers connected to the same running KittyKit instance see its total change via server-sent events. After a link opens, the app sends one empty POST to the same-origin `/api/count` route. File picks and conversion choices do not count. No visitor reset or general database API exists. A standalone static build can process files without a counter. Independent offline devices cannot share a live number.

The JavaScript process stores one SQLite row in `~/Library/Application Support/KittyKit/total.sqlite` on macOS or `$XDG_STATE_HOME/kittykit/total.sqlite` elsewhere (default `~/.local/state/kittykit/total.sqlite`). Override with `KITTYKIT_COUNTER_DB` outside any public directory. The endpoint accepts at most 20 increments per remote address in a 60-second window. Rate limits use short-lived process memory. This is an approximate activity count. Repeated client requests can inflate it and offline events are not replayed.

For a reverse proxy, set `KITTYKIT_ORIGIN` to the exact public origin, enable streaming on `/api/count`, and use a single process with persistent storage. Only set `KITTYKIT_TRUST_PROXY=1` when direct access is blocked and the proxy overwrites `X-Real-IP`. No hosting or Firebase account is needed for local use.

## Sharing

Install from Android Chrome and launch once online. Compatible apps can use the [PWA share target](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target). On iPhone and iPad, **Add Shortcut** includes instructions for sharing links with [Apple Shortcuts](https://support.apple.com/en-gb/guide/shortcuts/apd163eb9f95/ios). On desktop, use the browser install prompt or the instructions shown for that browser.

The app takes a shared file first. For links it checks the URL, text and title fields in that order. It opens the download page while fetching, including for links without extensions. Only the page name enters app history. An Android share is read once from a temporary on-device inbox. The iPhone Shortcut sends the URL in a fragment so it stays out of HTTP requests to KittyKit. A post URL is different from sharing the actual file. When a publisher blocks access, the page explains why no download is available.

## Browser tests

Run `npx playwright install chromium` and `npm run test:web`. The suite serves identical public bytes with and without cross-origin permission. It uses generated two-part video streams, simulated provider responses and an inert page with tracking traps to test discovery, selection, cancellation and rejection. It also checks offline conversion, a JPEG download, the iOS setup screen and an Android-style POST. No third-party site or physical phone is required.

## Optional analytics

Set `VITE_GA4_ID` to your GA4 web stream measurement ID in `.env.local` and rebuild. Without an ID analytics stays disabled. With an ID, visitors can allow or disable analytics from Privacy. Only after opt-in does the app load the Google tag in a dedicated document. Disable enhanced measurement in the web stream if you only want the explicit events below.

Events include page_view, link_submit, link_ready, open_error, preview_open, export_ready, export_error, save_tap, file_tap, share_tap and shortcut_tap. Taps describe intent. The app cannot confirm that a browser download completed. The event payload excludes entered addresses, media, file names, errors and the page query. Google can receive browser and connection metadata, including the host. Verify the production stream in GA4 Realtime before relying on reports.

[Component notices](public/licenses/NOTICES.txt) · [Artwork and icons](docs/artwork.md)
