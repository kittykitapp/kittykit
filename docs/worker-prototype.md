# KittyKat web prototype

These desktop checks used Chrome, the local Cloudflare Workers runtime and real public posts. A successful lookup only means a page supplied a file address. Chrome must receive the file, convert it and save it for the download to count as successful.

## Results on this computer

| Public sample | Worker lookup | File result |
| --- | --- | --- |
| [NASA astronaut applications](https://www.instagram.com/reel/Dfc1mYxFevS/) | Instagram’s embed provided an MP4 with cross-origin access | MP4 and MP3 both decoded fully with audible stereo sound |
| [NASA Reel](https://www.instagram.com/reel/DggJ6HXJodo/) | Instagram supplied a readable MP4 | Valid MP4 and MP3, with silence in the original audio track |
| [Another Reel](https://www.instagram.com/reel/Chunk8-jurw/) | The embed marked the video as blocked | KittyKat reported unavailable |
| [Big Buck Bunny](https://www.youtube.com/watch?v=aqz-KE-bpKQ) and [second sample](https://youtu.be/YE7VzlLtp-4) | The watch pages listed adaptive tracks without complete direct MP4 files | No download |
| [NASA TikTok](https://www.tiktok.com/@nasa/video/7676868860749827342) and [second NASA post](https://www.tiktok.com/@nasa/video/7665840565958872333) | Both returned download addresses | Both media requests returned HTTP 403 on a range request. Chrome reported a CORS error for the first sample. |
| [TikTok embed example](https://www.tiktok.com/@scout2015/video/6718335390845095173) | No download address | KittyKat reported unavailable |

For the astronaut Reel, FFmpeg decoded both saved files without errors. The 12,241,405-byte MP4 contained 720 × 1280 H.264 video and stereo AAC. The 1,444,557-byte MP3 contained about 63 seconds of 48 kHz stereo audio. Both measured −17 dB mean volume. A simulated multipart share to the service worker produced an identical MP4 to the pasted link. With Chrome offline, a cached copy of KittyKat converted a local WebM into H.264/AAC MP4.

These are sample results. Requests from a deployed Cloudflare location can receive different responses. The local runtime does not establish production CPU usage or Android share-menu behavior.

## How it works

1. Pressing Download sends only the canonical social post URL to `POST /api/resolve`. The browser removes tracking parameters. Local files and direct links skip this API.
2. The Worker reconstructs a supported public post URL, validates each redirect, reads a bounded HTML response and parses public metadata. It has a 15-second timeout, a 4 MiB page cap, a 4 KiB request cap and a rate limit of 24 lookups per minute per IP at a location. It rejects unrelated hosts, unsupported routes, credentials and cross-origin browser requests.
3. The response contains a temporary media address from an allowed platform domain or a reason the lookup failed. It carries a no-store directive. KittyKat uses no login cookies, challenge solvers or unrestricted video proxy.
4. The browser downloads the file directly, enforces its 256 MiB remote file cap and inspects the tracks. FFmpeg runs on the device. The build compresses its 30.7 MiB WebAssembly file to roughly 9.9 MiB to fit the [Workers static asset limit](https://developers.cloudflare.com/workers/platform/limits/). The browser decompresses it on demand.
5. If a platform withholds a file, use its own export or download option when available, then choose **Local file** in KittyKat.

## Reproduce a lookup

Start the local app with `npm run worker` and open [the prototype](http://127.0.0.1:8787/). To inspect the lookup independently, the command below hides the temporary media URL.

```sh
curl -sS http://127.0.0.1:8787/api/resolve \
  --json '{"url":"https://www.instagram.com/reel/Dfc1mYxFevS/"}' |
  node -p 'const { media, ...status } = JSON.parse(require("fs").readFileSync(0)); ({ ...status, foundFile: Boolean(media) })'
```
