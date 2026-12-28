# The people and projects behind KittyKit

[Ameya Kulkarni](https://www.linkedin.com/in/ameya-kulkarni-/) and [Nirbhay Pherwani](https://www.linkedin.com/in/nirbhaypherwani/) built KittyKit. The little cat gets the credit for fetching. The projects below do much of the work that makes it possible.

## Working with files

| Project | What we use it for |
| --- | --- |
| [FFmpeg](https://ffmpeg.org/) and [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | Media conversion in the browser. The wrapper and compiled core have separate licenses. [Source, build steps and checksums](public/licenses/ffmpeg-source.txt). |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | Read media tracks, work with browser codecs and write new files |
| [ogv.js](https://github.com/bvibber/ogv.js) and [dav1d](https://code.videolan.org/videolan/dav1d) | AV1 decoding |
| [Whisper](https://github.com/openai/whisper), [whisper.cpp](https://github.com/ggml-org/whisper.cpp), [the WASM package](https://www.npmjs.com/package/@fugood/node-whisper-wasm) and [model files](https://huggingface.co/ggerganov/whisper.cpp) | On-device speech recognition |
| [PDF.js](https://github.com/mozilla/pdf.js) and [pdf-lib](https://github.com/Hopding/pdf-lib) | Render PDFs, read text and create page exports |
| [zip.js](https://github.com/gildas-lormeau/zip.js), [pako](https://github.com/nodeca/pako) and [Marked](https://github.com/markedjs/marked) | Archives, document internals and Markdown |
| [tldts](https://github.com/remusao/tldts) and the [Public Suffix List](https://publicsuffix.org/) | Group related hostnames for the domain leaderboard |

## Sources and publishers

The [source directory](docs/sources.md) names each platform and its primary and backup services. It links to policies, project pages or documentation, including FFX, WebDownloader, TikWM, FxTwitter and the publisher APIs. It also lists the optional Cobalt integration. The app’s [Privacy page](https://kittykit.app/privacy) shows the active configuration.

Thank you to the people who document these interfaces. Availability can change. A listed service operates independently and sets its own rules. For the latest recorded tests, limitations and gaps in published policies, read [source checks](docs/source-checks.md) and [source review](docs/source-review.md).

## Assistant icons

The setup page uses [Lobe Icons](https://github.com/lobehub/lobe-icons) from `@lobehub/icons-static-svg` 1.107.0 ([MIT](public/licenses/lobe-icons.txt)). Product names and marks belong to their respective owners.

## Other services

- [Redirect Check](https://www.redirectcheck.org/terms) and [Domainee](https://domainee.dev/privacy) can expand short addresses. [PLC Directory](https://plc.directory/) helps locate a Bluesky server.
- A file can arrive from a publisher, a provider or a host such as RapidCDN, RapidCloud, [CloudFront](https://aws.amazon.com/cloudfront/), [Dropbox](https://www.dropbox.com/privacy) or [Google Drive](https://policies.google.com/privacy).
- [Cloudflare Pages](https://developers.cloudflare.com/pages/) serves the app and runs the MCP endpoint. [Firebase](https://firebase.google.com/) provides the official site’s analytics integration and shared counters. [Analytics notes](docs/analytics.md) explain the distinction.
- Apple’s [Shortcuts](https://support.apple.com/guide/shortcuts/welcome/ios) and the [Web Share Target API](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) let people send content from other apps.

## Tools, type and artwork

- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) and [Zod](https://github.com/colinhacks/zod) provide the protocol and input and output schemas. The local downloader uses [ipaddr.js](https://github.com/whitequark/ipaddr.js) to check network addresses. The SDK also uses [OpenTelemetry](https://opentelemetry.io/).
- [TypeScript](https://www.typescriptlang.org/), [Vite](https://vite.dev/), [Node.js](https://nodejs.org/), [esbuild](https://esbuild.github.io/), [sirv](https://github.com/lukeed/sirv) and [Playwright](https://playwright.dev/) power builds, local serving and tests.
- [Damion](https://fonts.google.com/specimen/Damion), [Lucide](https://lucide.dev/) and [Feather](https://feathericons.com/) contributed to the lettering and controls. See [artwork notes](docs/artwork.md) for Kitty’s poses and the sky.
- [Sharp](https://sharp.pixelplumbing.com/), [Kazuhiko Arase’s QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) and [jsQR](https://github.com/cozmo/jsQR) help generate and check the visuals and setup code. [Shields.io](https://shields.io/) renders the README badges.
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) is an optional, separately fetched helper for the classic local build. [ytdown](https://www.npmjs.com/package/@4thel00z/ytdown) belongs to an experiment in [trial](trial/). Neither runs in the hosted MCP tools.
- The README takes cues from the readable setup guides in [LocalSend](https://github.com/localsend/localsend), [cobalt](https://github.com/imputnet/cobalt) and [Playwright MCP](https://github.com/microsoft/playwright-mcp).

## Demo clips

The phone demo features [Moomin playing with a cotton bud](https://commons.wikimedia.org/wiki/File:Moomin1.webm), filmed by [Tet](https://commons.wikimedia.org/wiki/User:Tet) and released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). We used a silent excerpt and reframed it for a vertical screen. The landscape demo uses the KittyKit sunset animation.

We illustrated the feed, address bar, touch indicators and share sheet. The result screens are captures of the KittyKit web app running with sample media. The example links and profile are fictional. The mobile handoff varies by phone and installed apps.

## Notices and permissions

[Component notices](public/licenses/NOTICES.txt) link to license texts for bundled code, fonts and icons. [Additional notices](public/licenses/runtime.txt) include the MCP dependencies. The [lockfile](package-lock.json) records resolved package versions. Run `npm run credits` after updating packages or changing a source.

These licenses apply to their respective components. They don’t grant permission to reuse other people’s posts, KittyKit’s brand, the demo footage or the full application. Review [the release checklist](docs/release.md) before distributing a build.
