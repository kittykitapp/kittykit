# KittyKit

KittyKit previews and converts files on your device. Use Node 22.13+ and run `npm ci` once. Pick one way to start the app.

| Command | How links open |
| --- | --- |
| `npm run build && npm start` | Your browser reads files and pages that allow it. The local JavaScript process serves the app and counter. |
| `npm run laptop` | The same UI also uses a local process for supported public posts. Requires Python 3 with the `python3` command. |
| `npm run direct` | Desktop experiment on port 8796. The same local helper checks YouTube metadata only. Firefox saves each track directly from the source. |
| `npm run standalone` | Open `output/KittyKit.html` directly in a desktop browser. After the build, the file runs without Node or a local server. |

For the default and laptop servers, open [KittyKit](http://localhost:8790/) or [the uncached review page](http://localhost:8790/preview/). The files in `dist/` also work on static HTTPS hosting without the counter or local helper.

The standalone file includes the artwork and FFmpeg.wasm. Tap **+** to open a local file and convert it offline. This edition counts links until reload and has no analytics, share target or yt-dlp process. Pasted URLs still use the network and depend on the source allowing browser access. For example, YouTube can return a title and creator without granting access to the video. The same 256 MiB conversion limit applies, and the standalone worker uses extra memory for the input.

![KittyKit desktop](docs/desktop.png)

[Phone layout](docs/mobile.png) · [Download page](docs/preview.png) · [Vertical video](docs/portrait.png) · [Details](docs/details.png) · [ZIP reader](docs/zip.png) · [On-device app recommendation](docs/on-device.md)

## Files and links

Pasting a valid HTTP or HTTPS link opens the download page immediately. Type a link and press Enter for the same flow. Direct links use a HEAD request. Supported posts in laptop mode use a metadata query. No media transfer starts until you choose an action. Some publishers omit the size or refuse HEAD. Sizes marked ≈ are estimates. When a publisher reports a format, it can still decline the transfer.

Choose **Play**, **Preview**, **Find files** or **Download** when offered. Opening a page with several attachments asks you to pick one. A file picked via **+** or shared directly from another app opens on this device. The separate `#/download` page holds file data in memory. Tap the file size to see the selected download’s filename, format, byte count and available media or document details. Videos keep their aspect ratio and have play, seek, mute and fullscreen controls. **Paste Another Link** releases the preview and focuses the empty field. Reloading returns home. Choose an available format and tap **Download**. The original is available immediately for browser-supported files. Selecting a different format starts the conversion on this device. Selecting another option or closing the preview stops the current conversion. Images use Canvas. JPEG uses a white background for transparent pixels and image exports flatten animations. Audio and video use the bundled FFmpeg.wasm worker. Smaller MP4 sizes depend on source resolution.

PDF.js reads the local file in ranges and renders one page at a time for PDFs up to 256 MiB. The reader supports page jumps, 2× zoom and expansion. ZIP previews search the first 10,000 entries and render 40 at a time, without extracting them. ZIP directory reads above 16 MiB are rejected. Long paths are shortened in the index. Text previews show the first 96 KiB as inert text. Other files and documents that cannot be previewed retain their original download. Local processing does not establish that a file is safe to open.

### What the browser can read

- Direct files and supported pages must allow the browser to read their responses. The browser contacts the publisher and its file hosts directly without sending cookies or a referrer. Those hosts still see the visitor’s network address. KittyKit never sends the link or file to a hosted downloader.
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

This build keeps the helper on this computer. The previous phone tunnel and tunnel-specific signed Shortcut are outside the local flow. For direct phone sharing, see [Sharing](#sharing).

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

## Sharing

Install from Android Chrome and launch once online. Compatible apps can use the [PWA share target](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target). On iPhone and iPad, **Add Shortcut** includes instructions for sharing links with [Apple Shortcuts](https://support.apple.com/en-gb/guide/shortcuts/apd163eb9f95/ios). On desktop, use the browser install prompt or the instructions shown for that browser.

The app takes a shared file first. For links it checks the URL, text and title fields in that order. It opens the download page while checking details, including for links without extensions. Only the page name enters app history. An Android share is read once from a temporary on-device inbox. The iPhone Shortcut sends the URL in a fragment so it stays out of HTTP requests to KittyKit. A post URL is different from sharing the actual file. When a publisher blocks access, the page explains why no download is available.

## Browser tests

To test the standalone file, run `npx playwright install chromium firefox webkit`, `npm run standalone` and `node scripts/check-standalone.mjs chromium firefox webkit`. The test opens the HTML from disk with networking disabled, checks saved JPEG, MP3 and 144p MP4 files and fails on external requests.

Run `npx playwright install chromium` and `npm run test:web`. The suite serves identical public bytes with and without cross-origin permission. It uses generated two-part video streams, simulated provider responses and an inert page with tracking traps to test discovery, selection, cancellation and rejection. It also checks offline conversion, a JPEG download, the iOS setup screen and an Android-style POST. Generated picture and sound tracks cover local retrieval, merging, audio reuse, quality selection and export. The analytics check intercepts the tag request and verifies consent, fields and opt-out. No third-party site or physical phone is required.

## Optional analytics

Set `VITE_GA4_ID` or `VITE_FIREBASE_MEASUREMENT_ID` in `.env.local` to the public GA4 web stream measurement ID and rebuild. Analytics remains off until a visitor opts in through **Privacy**. See the [events, privacy boundaries and setup checks](docs/analytics.md). The live counter works independently.

[Component notices](public/licenses/NOTICES.txt) · [Artwork and icons](docs/artwork.md)
