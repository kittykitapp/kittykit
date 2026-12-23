# KittyKit

KittyKit previews and converts files in the browser. It runs on static hosting without a media server, proxy, laptop API or third-party downloader. Install dependencies with `npm ci`, build with `npm run build`, and preview `dist/` with `npm start`. Use HTTPS for hosting or localhost for development.

![KittyKit desktop](docs/desktop.png)

[Mobile preview](docs/mobile.png)

## Files and links

- Tap **+** for local files. The browser exposes the original immediately and prepares media exports using FFmpeg.wasm. Canvas handles image conversions. MP4 sizes below the original are generated on demand. JPEG uses white for transparency. Image exports flatten animation.
- Direct HTTP or HTTPS links contact the source in the user's browser. The source must permit browser access. Post pages, unreadable responses and invalid files do not count. No app backend retrieves media.
- **Share Kitty** sends only `https://kittykit.app/`. The public domain needs to serve this build before that link will work for recipients.
- The counter measures verified links in the current browser. It cannot measure unique people or confirm saves.
- Limit inputs and exports to 256 MiB. Available memory varies by device. Keep the app open until exports finish. Close the preview to stop pending work and release object URLs. Save only content you have permission to use.

## Sharing

Install from Android Chrome, launch once online, then share a file or compatible link from another app. The service worker reads one shared file through the local multipart inbox. On iPhone and iPad, **Add Shortcut** includes manual instructions for sending links with Apple Shortcuts via a URL fragment. The fragment stays out of HTTP requests. On desktop, use the browser install prompt or the instructions shown for that browser.

## Browser tests

Run `npx playwright install chromium` and `npm run test:web`. A local fixture serves the same bytes with and without cross-origin permission. The suite also exercises media validation, conversion, offline use, the iOS setup screen and an Android-style POST. It does not install anything on a physical phone.

## Optional analytics

Set `VITE_GA4_ID` to your GA4 web stream measurement ID in `.env.local` and rebuild. Without an ID analytics stays disabled. With an ID, visitors can allow or disable analytics from Privacy. Only after opt-in does the app load the Google tag in a dedicated document. Disable enhanced measurement in the web stream if you only want the explicit events below.

Events include page_view, link_submit, link_ready, open_error, preview_open, export_ready, export_error, save_tap, file_tap, share_tap and shortcut_tap. Taps describe intent. The app cannot confirm that a browser download completed. The event payload excludes entered addresses, media, file names, errors and the page query. Google can receive browser and connection metadata, including the host. Verify the production stream in GA4 Realtime before relying on reports.

[Component notices](public/licenses/NOTICES.txt) · [Artwork and icons](docs/artwork.md)
