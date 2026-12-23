# KittyKat

KittyKat previews a video and prepares MP4 and MP3 files in the browser. In laptop mode this computer hosts the web app and runs yt-dlp. Internet access is needed to fetch posts. Media files shared directly with the web app stay in the browser.

## Run the laptop version

From this folder, run `npm run laptop` and open [KittyKat on this laptop](http://127.0.0.1:8790/) in Chrome. Keep the command running while using social links. Press Ctrl+C to stop it. The loopback address works on this computer. Follow the phone steps below to reach the app over HTTPS.

For a fresh setup, use a recent Node.js (22.12+ with TypeScript type stripping), npm and Python 3.10+ on macOS or Linux. Run `npm ci` once. The launcher verifies the pinned yt-dlp release in `output/yt-dlp` or fetches it from GitHub if missing. The web converter is bundled locally.

1. Paste a public post URL. KittyKat starts automatically for recognized posts. For other media links, press Enter or tap the arrow.
2. Play the preview. On YouTube, KittyKat aims for 720p first. It prepares the MP3 if the clip has audio, then the other supported resolutions. Each file gets its own size and **Save** action when ready.
3. Tap **Save** beside the version you want. Clear the link with **×** to cancel pending work and release all temporary previews and files.

The browser may use memory and temporary storage for every version, even if you only save one. Keep the tab open. Closing or reloading it discards unsaved results. If an installed copy still shows the old interface, close all KittyKat windows and reopen it after the new app assets have loaded.

Only save media you have permission to download. Some links require login, have expired or are unavailable in your region.

### Connect an Android phone to the laptop

1. Keep `npm run laptop` running. In a second terminal in the same folder, run `npm run phone`. This uses the installed `cloudflared` CLI to create a [temporary HTTPS tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/).
2. Open `output/laptop/phone.png` on the computer and scan it with the phone. Alternatively open the complete link in `output/laptop/phone-link.txt` in regular Android Chrome. Keep the QR and full link private. Anyone possessing them can pair while the tunnel is active.
3. Wait for **Laptop connected**. Tap **Install app** or use Chrome's **Add to Home screen → Install** option. Launch the installed app once. A simple bookmark will not register a [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target).
4. From Instagram, YouTube or TikTok, tap **Share**, then **More** if needed, and select **KittyKat** in the Android share sheet. KittyKat loads the link and begins preparing the preview and files automatically. On iPhone, use **Copy Link** and paste into KittyKat.

The app shell, icons and install manifest are public at the temporary address. The full link pairs an HTTPS browser with the laptop via an HttpOnly session cookie. Sharing or pasting a supported post sends its canonical URL to the laptop immediately. The source media for each quality travels back through Cloudflare's tunnel. Keep the laptop awake and online.

Stop `npm run phone` with Ctrl+C to close access. Starting another tunnel changes the address and pairing link, so remove the previous installation and install from the new QR. Restarting only the laptop app preserves the existing tunnel while `npm run phone` stays active.

### How laptop mode works

- The `dist-laptop` build and `POST /api/source` run on one loopback address. No Cloudflare account or remote conversion service is required. The route accepts the app's own origin and validated HTTPS post URLs for the three sites. No login cookies, custom downloader options or direct server fetches of arbitrary input URLs are accepted.
- yt-dlp downloads the original source into a temporary directory. The server streams one or two files to the browser in a multipart response and removes them after transfer, cancellation or failure. The browser uses FFmpeg.wasm to combine tracks and encode the chosen output. Where the original tracks are already compatible, the browser copies them into the MP4 without re-encoding.
- For YouTube MP4, the server first requests separate H.264 video and M4A audio, with a combined-file fallback. Additional compatible video streams reuse the original audio. Instagram and TikTok use the clip's own soundtrack and may only offer a single compatible video. The laptop keeps track metadata for up to four posts in memory for up to three minutes. The browser checks the shorter video edge before labeling the file and skips duplicate sizes. Direct media links use browser fetch and need cross-origin permission.
- Limits are two simultaneous requests, a three-minute retrieval timeout, 256 MiB combined source data per download and 256 MiB per output. Short clips are best on memory-constrained devices. The Worker build and native app are separate.

### Desktop Chrome verification

A simulated share of the Chandra YouTube link filled the input, displayed the video and prepared six MP4s from 144p to 1080p plus MP3. With the browser offline, playback and explicit saves of 720p, 240p, 144p and MP3 succeeded. The Instagram and TikTok samples each produced a playable preview and two save options.

The three sample posts below produced local MP4 and MP3 files in Chrome. All six decoded end to end with non-silent stereo audio. FFprobe verified H.264 and AAC in each MP4 and an MP3 track in each audio export. The output files are in `output/laptop/downloads` and the measurements are in `output/laptop/verified.log`.

| Public sample | Video | Approximate duration |
| --- | --- | --- |
| [NASA on Instagram](https://www.instagram.com/reel/Dfc1mYxFevS/) | 720 × 1280 | 63 s |
| [Chandra Perseus sonification on YouTube](https://www.youtube.com/watch?v=1qLuEIfp1So) | 720 × 720 | 34 s |
| [NASA on TikTok](https://www.tiktok.com/@nasa/video/7676868860749827342) | 540 × 960 | 29 s |

The [Chandra audio and video credits](https://chandra.harvard.edu/photo/2022/sonify5/animations.html) also cover the second YouTube sample, [M87](https://youtu.be/FVleUUmU44E). A simulated browser share of its short link produced a 32-second MP4 with both tracks. These checks cover desktop Chrome only. The same URLs may return different results later or on a cloud host.

## Optional Cloudflare Worker prototype

Use Node.js 22.12 or later and npm. In this directory run the following commands.

```sh
npm ci
npm run worker
```

Open [KittyKat on this computer](http://127.0.0.1:8787/) in Chrome. Paste the NASA Instagram link above. If a compatible video is available, use **Save** beside the prepared MP4 or MP3. Availability can change. Only save content you have permission to download.

- `npm run worker` builds the app and starts the local Cloudflare runtime. It uses this computer’s internet connection.
- `npm run worker:check` type-checks, builds and runs a Wrangler deployment dry run without publishing.
- `npm run dev` and `npm run preview` run standalone Vite for UI work and local conversion. For social links use `npm run laptop` or the Worker prototype.
- For your own Cloudflare deployment, check the account with `npx wrangler whoami` and verify its plan in the dashboard. The command `npm run worker:deploy` publishes the Worker and website together. The web deployment excludes the APK. Installation, offline caching and browser share handling need HTTPS or localhost.

See [the Worker test results and implementation notes](docs/worker-prototype.md).

## Other versions

| Source | Android APK | Worker web app |
| --- | --- | --- |
| Instagram video | Tries a single public post | Works for some publicly embedded Reels |
| YouTube video or Short | Tries a single public video | No direct MP4 in the tested posts |
| TikTok video | Outside the Android prototype | Media delivery failed in the tested posts |
| Direct link to a media file | Public HTTPS links | Links that allow cross-origin reads |
| Audio or video from device storage | Yes, including offline | Yes, after the app finishes caching |
| Incoming shares | Android Share menu | On browsers and platforms supporting Web Share Target |

A [web share target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) can receive a page URL. The browser still enforces [cross-origin access rules](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS). KittyKat packages the web interface with a local Android downloader so a public post can be resolved without a proxy.

## Use KittyKat on Android

1. Install the debug APK generated by the Android build on an ARM64 phone running Android 10 or later with an up-to-date Android System WebView. The APK includes the interface and converter. It does not need a hosted website.
2. Tap **Share** on a supported video, then select **KittyKat** from the Android share sheet. If an app only shows its internal sharing menu, use **More** or copy the link and use **Paste** in KittyKat.
3. Choose **Save MP4** for video or **Save MP3** for audio. Files appear in the existing **Downloads/Riff** folder. The Android wrapper uses its own converter and only starts when you tap Save.

For social links, install only the APK to avoid two similar KittyKat entries in the share picker. The included APK is signed for development. A production release needs its own signing key.

[Phone preview](docs/mobile.png) · [Desktop preview](docs/desktop.png)

## Android build

Install JDK 21 and Android SDK platform 36 with Build Tools 36. Set `ANDROID_HOME` to the SDK directory if it is outside the standard macOS location. The project includes a Gradle wrapper.

```sh
npm ci
npm run android
```

This builds the web UI, verifies a pinned [yt-dlp executable](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12) against its SHA-256, stages the assets and builds the APK. Use this command after a clean or any UI change. The outputs are `public/Riff.apk` and `dist/Riff.apk`. Running `npm run build` subsequently copies that APK to the web build. Omit it from static hosting if you only want the web converter.

## Processing and limits

- Android handles [shared text and files](https://developer.android.com/training/sharing/receive) in MainActivity. A local-only WebView serves bundled assets. The web page cannot supply a file path or read arbitrary device files. The system picker or the incoming share grants access to a content URI.
- A private foreground service runs [youtubedl-android](https://github.com/yausername/youtubedl-android) with bundled Python, QuickJS and FFmpeg. No executable is fetched by the installed app. Direct media downloads use HTTPS. Completed files are published through MediaStore after the save succeeds.
- In the browser, the service worker receives a multipart share, passes the data through a temporary local cache entry and removes it when read. Abandoned entries older than 15 minutes are removed on the next launch. Media conversion uses a local [FFmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) worker. Keep the app open while converting. Remote inputs and outputs are capped at 256 MiB each. Devices with less memory may need shorter clips.
- A network connection is necessary to fetch a link from its source and media hosts. No media is uploaded for conversion. Source availability varies by region, sign-in requirements, rights restrictions and site changes. KittyKat does not use login cookies or unlock protected material. Live broadcasts and bulk playlists are outside its scope. Only save media you have permission to download.
- If a site changes, update the shared release and digest in `scripts/ytdlp.mjs`, review the dependency notices, and restart the laptop build or rebuild the APK.

## Verification

Desktop Chrome received simulated share submissions containing a link and a file. WebM converted to H.264/AAC MP4. The browser downloaded a valid MP3 from a direct link and converted a shared file to MP3 offline. A silent clip produced a missing-audio message and could then be saved as MP4. FFprobe verified the resulting tracks.

The pinned downloader resolved public YouTube and Instagram examples on the computer and retrieved a short YouTube sample. The Android project passed a clean assembly, lint with warnings and APK signature verification. The compiled manifest includes text, video and audio share filters. These desktop checks do not verify Android runtime behavior or an actual phone share.

[Component notices](public/licenses/NOTICES.txt) · [Artwork and icons](docs/artwork.md)
