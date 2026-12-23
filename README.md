# KittyKit

Share a public Instagram Reel, YouTube video or TikTok to KittyKit, or paste its link. Play the preview, then choose **Save** next to an MP4 resolution or the MP3. The browser prepares available versions automatically. Only the files you choose go to Downloads.

The **+** button opens local files. Direct media links must be accessible to the browser and pass a media check. The local counter records verified links, not unique visitors or completed saves. **Share Kitty** shares only https://kittykit.app/ and never includes a personal link, file or temporary tunnel URL. The public domain needs a working deployment before recipients can open it.

![KittyKit on desktop](docs/desktop.png)

[View the phone layout](docs/mobile.png)

## Run on a laptop

Use macOS or Linux with Node.js 22.12 or later, npm and Python 3.10 or later. From the project directory, run

```sh
npm ci
npm run laptop
```

Open [KittyKit on this computer](http://127.0.0.1:8790/). The first run downloads the pinned yt-dlp executable from GitHub and checks its SHA-256 digest. Keep the laptop awake and the command running while you use social links.

## Use a phone

Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) on the laptop. In a second terminal in the same directory, run

```sh
npm run phone
```

Scan `output/laptop/phone.png` or open the address in `output/laptop/phone-link.txt`. You can paste a link right away.

**The temporary HTTPS address is public.** Anyone with the address can use the laptop's downloader and bandwidth. Stop the tunnel with Ctrl+C when finished. A new tunnel gets a new address. Reinstall the Home Screen app and update the Shortcut when the address changes.

### Android

1. Open KittyKit in Chrome. Tap **Add Shortcut** or use **Add to Home screen → Install**.
2. Open the installed app once. In a video app, tap **Share → KittyKit**. Choose **More** if necessary.
3. The installed web app accepts links and audio or video files through [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target).

### iPhone and iPad

1. With the tunnel running, run `npm run shortcut` on a Mac. [Apple validates the Shortcut](https://support.apple.com/guide/shortcuts-mac/share-shortcuts-apdf01f8c054/mac) with the current site address. The generated Shortcut stays in `output/laptop/shortcuts/`.
2. In KittyKit, tap **Add Shortcut → Get iPhone Shortcut**. Open the file in Files and tap **Add Shortcut**. If you don't have a Mac, follow **Set up manually** instead.
3. Choose **Share → Send to KittyKit** in the video app. The Shortcut opens your browser with the link filled in.

You can also add a Home Screen icon in Safari. Opening the icon launches the standalone app. The Shortcut uses the browser because [Safari on iOS does not support Web Share Target](https://caniuse.com/mdn-manifests_webapp_share_target).

## How conversion works

- The browser extracts a supported post URL, removes tracking parameters and sends it to the laptop. The laptop fetches the source tracks with yt-dlp and removes the temporary files after transfer, cancellation or failure.
- [FFmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) runs on the viewing device. It combines video and audio, prepares MP3 when a soundtrack exists and reuses the audio for compatible YouTube resolutions. YouTube previews target 720p. Other services may offer only one resolution.
- Files shared from the device stay in the browser. Direct media links require the source to allow browser access. The phone tunnel carries the app, post requests and returned source tracks.
- Keep the tab open until you save. Closing the preview or choosing Cancel stops pending work and releases unsaved results. Reloading the app also discards them.

## Limits

The laptop accepts two simultaneous requests with a three-minute timeout per request. Source tracks together and each output file are limited to 256 MiB. Preparing several resolutions can use considerably more memory.

KittyKit fetches posts while signed out. Availability varies by post, region and service. For an age-restricted Instagram post, **Choose a saved video** lets you convert a copy already on your device. Only save media you have permission to download.

## Optional analytics

Set `VITE_GA4_ID` to your GA4 web stream measurement ID in `.env.local` and rebuild. Without an ID analytics stays disabled. With an ID, visitors can allow or disable analytics from Privacy. Only after opt-in does the app load the Google tag in a dedicated document. Disable enhanced measurement in the web stream if you only want the explicit events below.

Events include page_view, link_submit, link_ready, open_error, preview_open, export_ready, export_error, save_tap, file_tap, share_tap and shortcut_tap. Taps describe intent. The app cannot confirm that a browser download completed. The event payload excludes entered addresses, media, file names, errors and the page query. Google can receive browser and connection metadata, including the host. Verify the production stream in GA4 Realtime before relying on reports.

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the Vite frontend for UI development |
| `npm run test:web` | Build and test with Chromium after `npx playwright install chromium` |
| `npm run typecheck` | Check TypeScript |
| `npm run build` | Build the web app and offline cache in `dist/` |
| `npm start` | Serve an existing build and the download API |
| `npm run laptop` | Build and start the laptop server |
| `npm run icons` | Regenerate the Home Screen icons |

Use `npm run laptop` for the full flow. Static hosting alone cannot serve the download API. Generated links, signed Shortcuts, downloads, logs and build outputs stay out of Git.

[Component notices](public/licenses/NOTICES.txt) · [Artwork and icons](docs/artwork.md)
