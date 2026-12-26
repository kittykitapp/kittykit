# KittyKit classic edition

The classic and multi-source apps both open local files. Use `npm run build:classic` for the old static app, `npm run standalone:classic` for its local HTML, `npm run laptop` for the optional computer helper, `npm run direct` for the desktop track experiment, or `npm run providers` for the photo experiment. The classic and default builds share the destinations `dist/` and `output/KittyKit.html`.

## Files and links
Pasting a valid HTTP or HTTPS link opens the download page immediately. Type a link and press Enter for the same flow. Direct links use a HEAD request. Supported posts in laptop mode use a metadata query. No media transfer starts until you choose an action. Some publishers omit the size or refuse HEAD. Sizes marked ≈ are estimates. When a publisher reports a format, it can still decline the transfer.

Choose **Play**, **Preview**, **Find files** or **Download** when offered. Opening a page with several attachments asks you to pick one. A file picked via **+** or shared directly from another app opens on this device. The separate `#/download` page holds file data in memory. Tap the file size to see the selected download’s filename, format, byte count and available media or document details. Videos keep their aspect ratio and have play, seek, mute and fullscreen controls. **Paste Another Link** releases the preview and focuses the empty field. Reloading returns home. Choose an available format and tap **Download**. The original is available immediately for browser-supported files. Selecting a different format starts the conversion on this device. Selecting another option or closing the preview stops the current conversion. Images use Canvas. JPEG uses a white background for transparent pixels and image exports flatten animations. Audio and video use the bundled FFmpeg.wasm worker. Smaller MP4 sizes depend on source resolution.

PDF.js reads the local file in ranges and renders one page at a time for PDFs. Tap **Preview PDF** to start the reader for larger files. The reader supports page jumps, 2× zoom and expansion. ZIP previews search the first 10,000 entries and render 40 at a time, without extracting them. ZIP directory reads above 16 MiB are rejected. Long paths are shortened in the index. Text previews show the first 96 KiB as inert text. Other files and documents that cannot be previewed retain their original download. Local processing does not establish that a file is safe to open.

### What the browser can read

- Direct files and supported pages must allow the browser to read their responses. The browser contacts the publisher and its file hosts directly without sending cookies or a referrer. Those hosts still see the visitor’s network address. Choosing **Check with FFX** shares that public post URL with FFX. Files picked locally stay on the device.
- Pages up to 2 MiB are parsed in a detached template. The app checks media elements, download links, Open Graph audio and video, JSON-LD media content URLs and direct media anchors. It does not run page scripts or follow nested player pages. It ignores poster images and social preview cards. When a page lists several files, choose one before the browser requests its contents.
- [Wikimedia Commons file pages](https://commons.wikimedia.org/wiki/File:Example.jpg) use [MediaWiki image information](https://www.mediawiki.org/wiki/API:Imageinfo) and the original on Wikimedia’s upload host. Public Mastodon-style post URLs use the instance’s [status endpoint](https://docs.joinmastodon.org/methods/statuses/#get). The instance must expose the attachment and permit cross-origin browser access.
- For [HLS](https://www.rfc-editor.org/rfc/rfc8216) the app handles completed, unencrypted MPEG-TS and fragmented MP4 playlists with combined tracks. It offers a choice of variants and fetches up to 1,024 parts from the chosen playlist’s origin, without redirects. Live streams, encrypted media, separate audio playlists, byte ranges, discontinuities and DASH are unsupported.
- Without the optional local helper, KittyKit requests a YouTube title and author directly through [oEmbed](https://oembed.com/). It ignores the embed HTML and thumbnail. Playback opens at the publisher. The metadata carries no media file. A public watch page may play normally while [browser rules](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) restrict access by a different site. A service worker or WebAssembly module still uses browser networking.

- **Share Kitty** sends only `https://kittykit.app/`. The public domain needs to serve this build before that link will work for recipients.
- The browser buffers up to 256 MiB for retrieval and conversion. Larger direct links open at the source and the browser decides whether to display or save them. Original single-file downloads from the optional helper stream directly to the browser download manager. Large local files can still be selected and saved. Available memory varies by device. Keep the app open until exports finish. Go back to stop pending work and release object URLs. Save only content you have permission to use.

## Supported posts on this computer

`npm run laptop` builds the PWA, checks the pinned [yt-dlp](https://github.com/yt-dlp/yt-dlp) release against its SHA-256 digest and starts KittyKit on the loopback interface. The first run downloads the executable from GitHub. Only pages served by this local process can request tracks. The published app never probes the device for a helper. A phone opening the public site uses the browser flow.

For a recognized YouTube, Instagram or TikTok post, KittyKit strips extra share parameters and passes the normalized URL to the local helper. The helper first runs yt-dlp in simulation mode with format checks disabled. It returns only the title, duration, available single-file choices and estimated or reported sizes. The local process holds the normalized post and each format identifier for up to 15 minutes, indexed by a random key. An explicit download streams the selected original without buffering the complete file. Long recordings can be played at the publisher. Some sites offer higher resolutions only as separate tracks.

When you start local playback, the helper can fetch complete signed-out tracks. It removes temporary files after transfer and retains quality-switch metadata in memory for up to three minutes. The browser combines tracks, plays the result and prepares exports. When changing quality it can reuse the original audio. The source must make media available. Private posts, login requirements, age restrictions, source limits and unsupported formats can prevent a download.

This build keeps the helper on this computer. The previous phone tunnel and tunnel-specific signed Shortcut are outside the local flow. For direct phone sharing, see [Sharing](../README.md#sharing).

## Direct track experiment

Run `npm run direct` with Python 3 installed and open [the direct preview](http://127.0.0.1:8796/preview/) in desktop Firefox. This mode binds to loopback. For a supported public YouTube link, the local yt-dlp process looks up temporary track links. The helper disables its media routes. Temporary source URLs can contain IP or session information, so keep them private. KittyKit clears the links on leaving the preview. Browser history and download records are managed by Firefox.

1. Paste a link you have permission to save. KittyKit checks metadata and can load the thumbnail. Choose **Preview** to request the two tracks directly from the publisher. If the browser rejects a track, the page clears the track links.
2. Pick MP4, M4A or MP3 and choose **Download** to see the required tracks. Right-click each one and choose **Save Link As…**. Save the files under different names. A regular left-click may play a track.
3. For MP4, choose both completed files together to combine them without re-encoding. For MP3, choose just the saved audio file. Preview the result and choose **Download**. The original M4A needs no conversion.

Only separate AV1 or H.264 video up to 1080p and AAC audio with known, distinct sizes are eligible. The combined input and MP4 output must each fit a 768 MiB memory budget. Large files still need sufficient free browser memory. The normal conversion limit remains 256 MiB. This manual handoff was tested on desktop Firefox with the helper on the same Mac. A remote resolver, an expired link or a different browser can give different results. This experiment does not enable automatic YouTube downloads from a standalone file or shared phone link.

## Isolated Pages preview

Run `node trial/build.mjs` to build the static test site in `output/edge/site`. It has no resolver, analytics, background worker or shared counter. Direct browser-readable links and local files use the usual KittyKit controls. Social post links get an explicit unavailable message. There is no embedded publisher player.

`node trial/build.mjs --resolver` is an opt-in experiment for the single public sample `rboninyLdiU`. It builds a Pages Function that accepts a same-origin POST for that example only. The Rust WebAssembly module runs on Cloudflare and may return temporary track links to the browser. It only requests metadata from a fixed set of YouTube endpoints. No cookies, arbitrary URLs, media routes, account access or persistent storage are supported. Keep this build separate from the public app. A successful lookup did not reproduce reliably and YouTube returned a sign-in requirement. A cloud-generated URL may also fail on a different device or network. Do not use this experiment as evidence of working social downloads.

## Live count

Browsers connected to the same running KittyKit instance see its total change via server-sent events. A post with a listed download, a successfully opened linked asset or a large original sent to the browser counts once. The app sends one empty POST to the same-origin `/api/count` route. File picks and conversion choices do not count. No visitor reset or general database API exists. A standalone static build can process files without a counter. Independent offline devices cannot share a live number.

The JavaScript process stores one SQLite row in `~/Library/Application Support/KittyKit/total.sqlite` on macOS or `$XDG_STATE_HOME/kittykit/total.sqlite` elsewhere (default `~/.local/state/kittykit/total.sqlite`). Override with `KITTYKIT_COUNTER_DB` outside any public directory. The endpoint accepts at most 20 increments per remote address in a 60-second window. Rate limits use short-lived process memory. This is an approximate activity count. Repeated client requests can inflate it and offline events are not replayed.

For a reverse proxy, set `KITTYKIT_ORIGIN` to the exact public origin, enable streaming on `/api/count`, and use a single process with persistent storage. Only set `KITTYKIT_TRUST_PROXY=1` when direct access is blocked and the proxy overwrites `X-Real-IP`. No hosting or Firebase account is needed for local use.

## Sharing files

The classic edition takes a shared file first. For links it checks the URL, text and title fields in that order. It opens the download page while checking details, including for links without extensions. Only the page name enters app history. An Android share is read once from a temporary on-device inbox. The iPhone Shortcut sends the URL in a fragment so it stays out of HTTP requests to KittyKit. A post URL is different from sharing the actual file. When a publisher blocks access, the page explains why no download is available.

## Optional analytics

Set `VITE_GA4_ID` or `VITE_FIREBASE_MEASUREMENT_ID` in `.env.local` to the public GA4 web stream measurement ID and rebuild. Analytics remains off until a visitor opts in through **Privacy**. See the [events, privacy boundaries and setup checks](analytics.md). The live counter works independently.
