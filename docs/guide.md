# Using KittyKit

[Home](../README.md) · [Phone setup](#sharing) · [Development](#run-kittykit) · [MCP](../mcp/README.md)

## Start with a link or a file

Already looking at a public post? Put `kittykit.app/` before its full HTTPS address and press Enter. This shortcut sends the address to Cloudflare and can leave a record in hosting logs. Never use it for private or signed links. Some sites or browsers rewrite unusual paths. If that happens, paste the original link into the app instead.

Tap **+** to open local files. You can also paste a public link or share it with KittyKit. KittyKit checks the source and shows a preview when it can. A file is saved only when you press **Download**. KittyKit can show a cover or a still while the file loads. For compatible MP4s, tap play to preview up to four seconds without sound. The browser still transfers and checks the original before enabling Download.

- For video, KittyKit tries to show a still from the same transfer. MP3 needs an audio track. **Compress** aims for 70% of the short edge, up to 720 pixels. The PWA uses browser codecs where available, including a local dav1d decoder for supported 8-bit AV1 clips. The browser writes to temporary local storage when possible. If the result would be bigger, Kitty tries a lower setting and compares the actual sizes. It keeps the original if neither copy saves space.
- **Subtitles & Transcript** in the PWA reads the first usable text track in a video or audio file. Otherwise, **Transcribe** runs multilingual Whisper Tiny in a worker on 30-second chunks. The first use fetches a [32 MB model](https://huggingface.co/ggerganov/whisper.cpp) and the browser may cache it. Audio and transcript text stay on the device. Review generated wording and timing, then download SRT, VTT or TXT. The standalone HTML build does not include the speech worker.
- Direct file links support common images and audio, paged PDFs, searchable ZIP listings, and the text and Office formats below. KittyKit can open public photo posts on Reddit, X, Mastodon, LinkedIn and Bluesky when the publisher or a supported source provides the image. For mixed galleries, choose one attachment. You can also drop a file or paste an image directly.
- **Facebook video (beta)** accepts public video, Watch and Reel links. For short shares, KittyKit needs a redirect to a full video link. A provider can see the video ID. Private groups and sign-in are unsupported.
- A Reddit post and a Reddit video link are different. KittyKit can read a public `v.redd.it` clip directly, try another listed size and join separate tracks on the device. An ordinary Reddit post still needs a lookup service. See [source coverage and failure tests](providers.md).
- Google search redirects are unwrapped on the device. A share page may contain only a preview. For Adobe Scan, use **Share a copy** and send the PDF or save and pick it with **+**. A file the viewer can’t render can still be saved if the browser can read the original.

## Preview formats

| File | What you can see |
| --- | --- |
| PNG, JPEG, GIF, WebP, AVIF, BMP, APNG, ICO | Images fit a charcoal frame. Transparent pixels show a subtle grid. |
| MP4, MOV, WebM, MKV, M4V, MP3, WAV, AAC, M4A, FLAC, Ogg, Opus, AIFF | Playable tracks and sound-reactive waves when the device can decode them. Browser, container and codec support vary. |
| PDF | Scroll a page, zoom, jump to a page or expand the reader. For files over 96 MiB, choose Preview PDF first. |
| ZIP | Search and page through the first 10,000 entry names and sizes. Entries stay in the archive. |
| Markdown, CSV, TSV, JSON | Switch between formatted text, tables or indented JSON and the original source. Embedded HTML stays inert and linked images never load automatically. |
| Plain text, code and captions | Read literal text. Text previews show the first 96 KiB. Tables show up to 200 rows and 30 columns. |
| DOCX, PPTX, XLSX | A text excerpt, text from the first 50 slides, or raw values from the first visible worksheet. Layout, charts, formulas and embedded assets are omitted. Large or protected documents may have no preview. |

Local files have the widest coverage. Pasted links also need browser access, a supported response type and validation. KittyKit keeps the original available when it can’t display a local file.

Open the format menu to **Extract Pages** (for example `1–3, 5`), **Split to ZIP**, save the current **Page as PNG** or **Export Text** from a PDF. Text export uses the existing text layer, so scans need OCR elsewhere. PDF page exports copy the pages into a new document. Signatures, forms, outlines and other document-level features may change. Page extraction and splitting can require enough memory for the PDF and its output. Keep the original.

For other documents, **Print / Save PDF** opens the browser print dialog with the current preview. **Preview Text** uses the displayed content, including any truncation. PDF saving depends on your system’s print options.

**Compress** makes a smaller playable video, audio file, still image or PDF on your device. Kitty keeps the original selected when the new copy would be larger or the format can’t be safely compressed. Image compression may change format, quality or metadata. Large photos scale down to fit a 16 megapixel canvas with a maximum edge of 8,192 pixels. Keep the original for full resolution.

**Create ZIP** packs the original bytes into an archive, even if the archive is larger. This is a separate choice. Pick **Original** or the original format to stop an export, or tap **Cancel** during a standalone ZIP operation.

- The hosted site has separate `/about`, `/help`, `/setup`, `/privacy`, `/terms` and `/analytics` routes. The standalone file uses fragment navigation. **File Info** names the service that supplied a file.

See the [source review](source-review.md) for policy links, known coverage gaps and operational limits.

## Run KittyKit

Use Node 22.14+ and run `npm ci` once.

| Command | Result |
| --- | --- |
| `npm run dev` | Development preview in a local browser |
| `npm run standalone` | A self-contained `output/KittyKit.html` for desktop Chrome |
| `npm run build` | Web app and the optional Pages Worker in `dist/`. Run `npm start` to preview it at [localhost](http://localhost:8790/). |
| `npm run videos` | Both `output/KittyKit-Video.html` and `output/video-pwa/` |

## Analytics and link handling

Tap the paw to open **Analytics**. The global leaderboard combines short links with the main domain, so `youtu.be` and `youtube.com` both count toward YouTube. **Sources** shows how many links each source opened and its share of attributed opens. **Global Traffic** shows page views or successful opens by hour, day or week. See [how the counters work](analytics.md).

The player animates Kitty and the waveform from the sound of the file on your device. Video waveforms appear only during audible playback with motion enabled. For local audio files, the app samples up to two short segments to draw a still waveform before playback and while paused or muted. With reduced motion enabled, audio files keep the still. Silent or unsupported tracks can have no waveform. The [source guide](providers.md) explains how each lookup and download works. Paste starts the lookup immediately. Press Enter after typing. The signed iOS shortcut sends the original shared text and detected links in a Base64 fragment at `/send#share64=`. KittyKit clears the fragment, then extracts one URL on device. Older shortcuts can send a URL-encoded `#url=` or `#text=` fragment. For sharing to an installed app, serve the static folder over HTTPS. The share target accepts a file or a link in the text, title or URL fields. A local HTML file cannot register as a share target.

KittyKit needs internet access to retrieve a link. Matching sources receive the cleaned public post link or ID. The browser accepts the first valid offer, cancels remaining lookups and requests the selected file. If playback verification stalls, KittyKit checks the same file again locally. After a failed transfer it tries another available source. After 12 seconds without a progress update, most sources offer **Retry now**. During WebDownloader transfers KittyKit waits for the current job and retries a refused start at most once. On Facebook, Instagram, TikTok, LinkedIn, X, PeerTube.fr, Bluesky, Mastodon.social, Twitch clips and Wikimedia Commons, backups join if the primary lookups take eight seconds or fail. Some backups are alternative endpoints on the same service. Redirect Check or Domainee can expand a supported short link. A generic lnkd.in code must lead to a LinkedIn post and a pin.it code must lead to a Pinterest Pin before a video lookup. Dropbox file shares go directly to Dropbox. Google Drive links are tried only with Google and remain unverified. Other websites can work directly when the publisher allows browser access.

## Large files

The default PWA opens local files directly and reads media in slices during conversion. The picker works offline once the site has finished caching. For links, transfers of 16 MiB or more and those of unknown size stream to temporary browser storage where supported. The converter can also write its result directly to this storage. Closing the preview clears its working files. A later visit cleans up after interrupted sessions.

There is no fixed input limit for originals in the default app. Space for the transfer, converted file and saved copy, decoder memory and source availability still matter. Without private storage the browser manages downloaded blobs and conversion output has a memory guard. The standalone HTML also needs memory for conversion inputs. Large PDFs wait for a tap before opening the reader.

When an Instagram backup provides separate video and audio, KittyKit joins them locally. Selecting MP3 extracts embedded sound locally with FFmpeg. If the MP4 contains no audio track, KittyKit can request a separate MP3 from the winning service when it advertises one. **Try another source for audio** keeps the original MP4 available while checking the remaining sources. A genuinely silent video has no sound to recover.

The web interface runs as a static site. The [MCP endpoint](../mcp/README.md) runs separately at `/mcp`. Video providers receive requests directly from the browser. There is no KittyKit download server or embedded provider page. The official site supports [Firebase Analytics](analytics.md) with a persistent choice in the menu and **Privacy**. The standalone file runs without analytics. The services run their own servers and see your IP address. Use only public links you have permission to save. [Copyright and launch considerations](copyright-and-launch.md)

## Sharing

For production use `KITTYKIT_SHORTCUT_HOST=kittykit.app npm run build` after signing for `https://kittykit.app`. Verify the signed file is present in `dist/shortcuts/kittykit.app/` before deploying the static output to the `kittykit-app` Pages project on branch `main`. Keep the separate trial project on its preview shortcut.

On a computer, **Set Up on Phone** shows a QR code for [phone setup](https://kittykit.app/setup). Scanning opens the matching phone action. The code contains only the fixed setup address with a `#qr` marker. Regenerate it with `node scripts/phone-qr.mjs` if the address changes. The browser still handles desktop installation and bookmarks. Older links to `/?setup=auto` open the setup dialog unless there's an incoming share. **Share KittyKit** sends friends to the homepage.

- **Android** — Tap **Install on Android** in Chrome to install, then launch once online. Compatible apps can use the [PWA share target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target).
- **iPhone and iPad** — Choose **Set Up on iPhone** or **Set Up on iPad**, then **Download Shortcut** in Safari. Open the downloaded file in Files, tap **Add Shortcut** (choose **Replace** for an older version), then use **Share → Send to KittyKit**.

On a preview, **Share** passes the selected file and “Fetched with KittyKit.app” to the device’s share sheet. Recipients can ignore caption text. Without file sharing, the user can save and copy the caption. **Menu → Share pasted videos** is opt-in on devices with file sharing. It only applies to verified videos pasted into the link box. Turning it on with a pasted video ready opens the picker for that video. If the browser requires another gesture after a transfer, use **Tap to Share**.

To provide the optional download, run `node scripts/shortcut.mjs https://your-site.example` on macOS with your actual HTTPS origin. Apple receives the workflow and site address for signing. Build with `KITTYKIT_SHORTCUT_HOST=your-site.example npm run build` to package the signed file and Pages headers. The default preview build picks up a signed workflow for `merged.kittykit-direct-trial.pages.dev` if present. Signed workflows stay out of Git. Hosts without a signed workflow offer paste instead. Sign again and replace the installed Shortcut if the hostname changes.

## Search and sharing

The production build generates static public pages, titles and descriptions, canonical links, Open Graph and X cards, JSON-LD, `robots.txt`, `sitemap.xml` and `llms.txt`. Edit `src/ui/search.ts` for metadata and help answers, and `src/ui/page-content.ts` for public page copy. The FAQ markup and visible answers come from the same list. Keep the share receiver, analytics relay, user inputs and transient previews out of the public index. Run `node scripts/check-search.mjs` after a build to check the initial HTML and in-app navigation.

## Browser tests

After installing the Playwright browsers, run `npm run test:videos` for the default build. This checks a failed transfer followed by a working alternate source, MP4 bytes and MP3 conversion, global rankings, stamps, the cookie notice, event redaction, and document readers, delayed transfers, public pages and incoming video links in Chromium, Firefox and WebKit. The tests use a generated clip and intercept external requests.

Run `npm run test:large` to check the file picker, playback, original download, conversion, a transfer without a known length and cleanup in mobile layouts. The test uses a two-second silent MP4 padded to 300 MiB, so it exercises storage and byte counts without simulating the cost of a long transcode. Chromium also exercises the offline app, an MP3 export above 256 MiB using generated silence, and the file share target.

### Classic edition

To test the standalone file, run `npx playwright install chromium firefox webkit`, `npm run standalone:classic` and `node scripts/check-standalone.mjs chromium firefox webkit`. The test opens the HTML from disk with networking disabled, checks saved JPEG, MP3 and 144p MP4 files and fails on external requests.

Run `npx playwright install chromium` and `npm run test:web`. The suite serves identical public bytes with and without cross-origin permission. It uses generated two-part video streams, simulated provider responses and an inert page with tracking traps to test discovery, selection, cancellation and rejection. It also checks offline conversion, a JPEG download, the iOS setup screen and an Android-style POST. Generated picture and sound tracks cover local retrieval, merging, audio reuse, quality selection and export. The analytics check intercepts the tag request and verifies consent, fields and opt-out. No third-party site or physical phone is required.

## Other builds and resources

The [classic edition](classic.md) includes the local file tools, optional laptop helper and separate experiments. Its builds share the same output paths as the video app.

[Component notices](../public/licenses/NOTICES.txt) · [Artwork and icons](artwork.md)
