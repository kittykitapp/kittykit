# Public link checks · December 26, 2026

Chromium saved 25 of 32 samples across 22 of 29 hosts. Each row describes a single public link at the time of the test. Signed links expire and providers can change or rate-limit requests.

The [browser check](../scripts/check-live-sources.mjs) opens the share target, checks the preview and saves a file to temporary storage. The last column shows the separate rerun with selected provider requests blocked. A dash means we skipped that rerun.

| Sample | Shared host | Result | With a route blocked |
| --- | --- | --- | --- |
| Instagram | www.instagram.com | video/mp4 · 1,366,524 bytes | Saved |
| YouTube | www.youtube.com | video/mp4 · 256,603 bytes | Saved |
| TikTok | www.tiktok.com | video/mp4 · 3,777,355 bytes | Saved |
| Reddit | www.reddit.com | video/mp4 · 1,411,055 bytes | — |
| X | x.com | video/mp4 · 3,246,466 bytes | Saved |
| PeerTube | peertube.fr | video/mp4 · 368,975 bytes | Saved |
| Bluesky | bsky.app | video/mp4 · 2,952,656 bytes | Saved |
| LinkedIn | www.linkedin.com | video/mp4 · 6,839,421 bytes | Saved |
| Mastodon | mastodon.social | video/mp4 · 128,323 bytes | Saved |
| Twitch | clips.twitch.tv | video/mp4 · 3,534,619 bytes | Saved |
| Pinterest | www.pinterest.com | video/mp4 · 16,918,414 bytes | — |
| Wikimedia Commons | commons.wikimedia.org | video/mp4 · 2,645,257 bytes | — |
| FacebookLegacy | www.facebook.com | No file | — |
| Vimeo | vimeo.com | No file | — |
| GIPHY | giphy.com | image/gif · 1,799,229 bytes | — |
| Imgur | imgur.com | image/jpeg · 663,497 bytes | — |
| GitHub | github.com | text/markdown · 9,834 bytes | Saved |
| Drive | drive.google.com | No file | — |
| Dropbox | www.dropbox.com | application/pdf · 55,321 bytes | — |
| Vecteezy | www.vecteezy.com | No file | — |
| Dailymotion | www.dailymotion.com | video/mp4 · 2,829,556 bytes | — |
| Pexels | images.pexels.com | image/jpeg · 84,823 bytes | — |
| Unsplash | images.unsplash.com | image/jpeg · 50,718 bytes | — |
| Adobe | www.adobe.com | No file | — |
| W3C | www.w3.org | No file | — |
| OpenLibrary | covers.openlibrary.org | No file | — |
| Mozilla | mozilla.github.io | application/pdf · 1,016,315 bytes | — |
| MDN | interactive-examples.mdn.mozilla.net | video/mp4 · 1,128,375 bytes | — |
| CommonsPhoto | commons.wikimedia.org | image/jpeg · 9,022 bytes | Saved |
| XPhoto | x.com | image/jpeg · 216,152 bytes | Saved |
| RedditPhoto | www.reddit.com | image/jpeg · 83,616 bytes | — |
| RedditClip | v.redd.it | video/mp4 · 417,622 bytes | — |

## What still depends on a provider

- Ordinary Reddit video posts still depend on FFX for discovery. A direct v.redd.it clip includes the asset ID and can use Reddit’s own playlist.
- A separate build with FFX disabled saved all eight selected samples (YouTube, Instagram, X, Twitch, LinkedIn, Mastodon, Bluesky and the direct Reddit clip).
- With the first three PeerTube lookups blocked, Pair 2 Jeux returned metadata for both test clips. The browser read the files from peertube.fr.
- The Adobe sample was a PDF URL. Sharing a PDF attachment from a phone uses a different path. The Vecteezy sample was a listing page.

Run `node scripts/check-live-sources.mjs --live` after building the app. This sends the sample links to real services. Add sample names to limit the checks, for example `--live Reddit RedditPhoto RedditClip`.

## Facebook follow-up

The original 32-sample baseline above predates the Facebook beta. The legacy clip still failed on recheck. Two additional examples came from [USGS](https://water.usgs.gov/alerts/2019/item_2019-04-12_15%3A14%3A34.html) and the [National Weather Service](https://www.weather.gov/mhx/Feb162016SevereEvent). The browser opened a preview and checked the saved MP4 size against the preview bytes. The results below show bytes saved.

| Public page | ClipDrop, Chromium and mobile WebKit | Only Video Redes, Chromium | Only WebDownloader, Chromium |
| --- | ---: | ---: | ---: |
| USGS river measurement | 2,344,969 | 838,767 | 2,344,969 |
| National Weather Service radar | 160,688 | 160,688 | Request declined |

Run `node scripts/check-live-sources.mjs --live Facebook FacebookSecond`. Add `--webkit` to emulate an iPhone. Add `--fail-first --no-webdownloader` to isolate Video Redes or `--fail-first --no-redes` to isolate WebDownloader. The checks block the other requests in the test browser. Short links, Reel routing, mismatched replies and invalid file recovery use local fixtures. Real posts can be inaccessible, silent or removed.

Other candidates stayed off. Two Vimeo links yielded no usable video. One Reddit response provided only a relative path without a verified file host. Additional Pinterest and Dailymotion lookups returned media addresses that the test browser could not read.
