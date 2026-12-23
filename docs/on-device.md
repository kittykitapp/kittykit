# A local download flow for KittyKit

## User experience

Start with the PWA so anyone can try a link or a local file. For frequent use, make KittyKit available in the system share sheet. Aim for one short path from another app.

1. Share a link or a file with KittyKit.
2. See the file, size and available formats. If there are multiple files, choose one.
3. Download to the device. Keep the original available when a preview cannot be rendered.

Keep files on the user’s device. A link still contacts the publisher. A cloud job, even a temporary one, would receive the source address and handle the bytes. A global count also needs a shared service. The local counter is independent of file processing.

## Available on a computer

Run `npm run laptop` in the app checkout. Ameya’s retrieval process and the browser run on the same computer. The helper receives only supported post links, while direct files and supported pages use the browser. The helper listens on the loopback interface and does not expose a public tunnel. A self-contained desktop package could bundle the dependencies behind a single launch icon.

## First mobile pilot

Start with Android. Ameya’s [share receiver](https://github.com/kittykitapp/kittykit/blob/2b9e328/android/app/src/main/java/app/riff/local/MainActivity.kt) and [download service](https://github.com/kittykitapp/kittykit/blob/2b9e328/android/app/src/main/java/app/riff/local/DownloadService.kt) are in the repository history. The old app accepts shared links and selected media, uses a packaged web interface, and relies on native code and bundled tools. It needs integration with this interface and a device test. It is separate from the current browser build.

Reuse the preview and export interface. Keep system file access restricted to the shared item or a user-selected file. Give the app a specific operation for a user-initiated download. Do not expose a general network proxy to web pages. Use public endpoints and formats the source makes available for download, and respect access restrictions. A device process can make its own HTTP requests, but a public page alone does not guarantee a downloadable asset.

For iPhone, test a share-sheet extension with direct files and authorized sources early. [Apple’s review rule 5.2.3](https://developer.apple.com/app-store/review/guidelines/#intellectual-property) requires explicit authorization from third-party sources for their audio and video downloads. Check that constraint before investing in a provider integration. [Google Play’s intellectual property policy](https://support.google.com/googleplay/android-developer/answer/9888072?hl=en) also applies to Android distribution.

## How to judge it

Test a real share from Messages or a browser, a long filename, a portrait video, an offline file, an unsupported file and a blocked page on each phone. Check the saved bytes and confirm that no source URL, filename or media reaches a KittyKit service. Watch whether people can finish a second share unaided. A global counter cannot measure repeat use by individual people.

After the file operations are stable, an optional [local MCP connection over stdio](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports#stdio) could expose inspection and conversion within an explicitly selected directory. Keep raw content and private file paths out of agent responses by default.
