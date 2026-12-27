# Video sources in KittyKit

The default app accepts a public HTTPS post or direct file link. See the [source review](source-review.md) for policies and direct file support. The [registry](../src/sources/video-routes.json) contains two sample posts per fully checked social platform. The leaderboard counts domains independently of these sample posts. Only named services implemented in [video-sources.ts](../src/sources/video-sources.ts) and allowed for a matching platform can receive a post. Shared storage links take a separate, publisher-only path.

## Coverage

| Public video links | Sources | Lookup services |
| --- | ---: | --- |
| YouTube | 2 | [FFX](https://github.com/devyasinx/free-video-downloader-api#api-reference) and [WebDownloader](https://save.brianrianrehan.com/docs) |
| Instagram | 6 | [BTCH](https://github.com/hostinger-bot/btch-downloader), [IrengCloud](https://apiku.irengcloud.com/swagger.json), WebDownloader, FFX and [IG Linker](https://dowdstagram.com/), with ClipDrop as backup |
| TikTok | 6 | [TikWM](https://www.tikwm.com/), Jawad Tech, WebDownloader, IrengCloud and [Video Downloader API](https://huggingface.co/spaces/asdffdgdf/video-downloader-api/blob/main/README.md), with [Void](https://ivoid.web.id/openapi.json) as backup |
| Reddit native video posts | 1 | FFX |
| Facebook videos (beta) | 3 | ClipDrop, with Video Redes and WebDownloader as backups |
| Dailymotion and dai.ly (beta) | 1 | Dailymotion confirms public visibility before WebDownloader receives the cleaned link. |
| Twitch clips (beta) | 2 | FFX, with ClipDrop as backup |
| Pinterest photos and video Pins and pin.it (beta) | 1 | WebDownloader |
| X or Twitter | 6 | [FxTwitter](https://github.com/FxEmbed/FxEmbed/wiki/Status-Fetch-API), [VXTwitter](https://github.com/dylanpdx/BetterTwitFix/blob/main/api.md), WebDownloader, FFX, Video Downloader API and Video Redes (backup) |
| PeerTube.fr local, downloadable videos | 4 | [PeerTube](https://docs.joinpeertube.org/api-rest-reference/api/models/videodetails.html), with MakerTube, InfoSec Video and [Pair 2 Jeux](https://videos.pair2jeux.tube/about/instance) as backups |
| Bluesky native videos | 6 | [Bluesky](https://docs.bsky.app/docs/api/app-bsky-feed-get-post-thread), FFX, [FxBluesky](https://api.fxbsky.app/2/openapi.json), [Slingshot](https://slingshot.microcosm.blue/openapi) and [ClipDrop](https://clipdrop-ten-sage.vercel.app/docs.html), with [Bluesky PDS](https://docs.bsky.app/docs/api/com-atproto-repo-get-record) as backup |
| LinkedIn | 3 | FFX, ClipDrop and [Video Redes](https://github.com/corbaz/video-redes) (backup) |
| Mastodon.social | 4 | [Mastodon](https://docs.joinmastodon.org/methods/statuses/#get), FFX and ClipDrop, with [batch status lookup](https://docs.joinmastodon.org/methods/statuses/#index) as backup |
| Wikimedia Commons WebM pages | 3 | [Wikimedia](https://www.mediawiki.org/wiki/API:Imageinfo) and FFX, with [Commons REST](https://www.mediawiki.org/wiki/API:REST_API/Reference) as backup |
| Dropbox shared videos | 1 | Dropbox’s file host |
| Google Drive shared videos | 0 verified | A direct read is attempted with Google only. The checked links failed in Chrome. |

The app has 41 checked combinations and seven beta combinations across 25 source names, plus Dropbox. Thirteen combinations are backups. The counts include alternate publisher endpoints. Several may lead to the same file host, upstream service or operator. Some short share links supply too little information for every lookup.

### Facebook videos (beta)

KittyKit extracts a numeric ID from Watch, video.php, Reel or page video links. A short fb.watch or Facebook share link must first resolve to an HTTPS Facebook video or Reel. The redirect checkers receive the clean short link. The video services receive only a standard Watch link with the ID. KittyKit excludes group URLs and never sends browser cookies or a Facebook login to the services.

ClipDrop goes first. If its lookup fails, takes eight seconds or returns a broken file, Video Redes and WebDownloader can try. The first two services must echo the correct link and supply a signed MP4 on a Facebook video host. Both can point to the same underlying asset. WebDownloader checks the ID and can deliver the file from its own infrastructure. The browser checks the file type and playback before enabling Download. See [results and limitations](source-checks.md#facebook-follow-up).

### Twitch clips and Pinterest photos and video Pins (beta)

Twitch channel clip links and clips.twitch.tv shares use the same case-sensitive clip ID. FFX gets the cleaned clip link. KittyKit prefers a signed 720p H.264 rendition when available. ClipDrop can supply a backup whose source URL and thumbnail asset ID match the clip response. Both services use the same Twitch file host. Some backups use HEVC, which requires compatible playback on the device. This route covers individual clips only.

For pin.it shares, Redirect Check or Domainee must return a recognized Pin, either directly or through Pinterest’s shortener with the same share code. KittyKit removes sender, invitation and tracking parameters before sending the canonical Pin URL to WebDownloader. For video Pins, the returned ID must match and the response must include an MP4 video option.

For images, KittyKit recognizes WebDownloader’s Pinterest photo galleries with one to 100 images and no audio or video. The gallery adapter may return its own 12-character ID, so the original Pin ID cannot always be independently checked. KittyKit requests the selected photo from the same service using the cleaned Pin URL and verifies its file signature and image decoding. Mixed galleries and thumbnail-only results are excluded. A live single-image Pin returned a 2500 × 1658 JPEG. Multiple selection options were checked with a test response.

Live checks covered Twitch metadata and file headers, Pinterest short links, and Pinterest format metadata. Preview and save checks used a generated clip. Full delivery and audio availability on the original videos remain unverified.

### Dailymotion beta

KittyKit extracts the ID from a video, embed or dai.ly link and asks Dailymotion to confirm a published, public recording without password protection. If this fails, the lookup stops. WebDownloader receives only the canonical video URL. Its reply must match the ID and list an MP4. Sources may advertise separate tracks. The returned MP4 must pass a playback check and include an audio track. Dailymotion's own [download URL feature](https://developers.dailymotion.com/docs/generate-download-urls) requires partner access.

Two live metadata checks returned matching MP4 options. The browser preview, save and MP3 checks used a generated clip in place of the remote file. Live file delivery remains unverified.

## Does KittyKit use a headless browser?

No. Your open browser uses JavaScript `fetch` requests to ask for structured data. It never opens an invisible downloader page, types into a form, clicks a provider’s buttons or embeds a provider’s ads. Headless Chrome runs on the development computer during testing. It opens KittyKit, submits sample links and checks that the preview and Download button work.

For example, sharing a YouTube link starts two requests. FFX receives a cleaned URL in its lookup address. WebDownloader receives the URL in a JSON message. If FFX returns a valid signed video address first, KittyKit cancels the WebDownloader lookup and reads the file from FFX. If WebDownloader returns a valid MP4 option first, KittyKit asks it to prepare and stream one MP4. If the file stalls or fails verification, KittyKit tries a remaining source automatically.

The following describes the requests the app makes. Each provider controls its own servers and may change how it obtains files internally.

| Source | What the browser asks for | Where the file comes from |
| --- | --- | --- |
| FFX | Public post URL via `/ffx/`. The reply lists media choices. | A signed FFX stream, a reviewed delivery service or the publisher, depending on the platform. |
| WebDownloader | `POST /api/v1/info` for the available formats. | The winner receives a separate download job. Its server can combine tracks and streams the MP4 back. |
| Video Downloader API | `POST /extract` for available formats. | A second request gets a combined TikTok MP4 or asks the winning server to merge X video and sound. |
| Video Redes | If the main sources are slow or fail, the browser sends a public Facebook, LinkedIn or X post to the community server’s `/api/extract` endpoint. | A verified Facebook, LinkedIn or X file host. KittyKit ignores document previews and server download jobs. |
| Void | If the primary TikTok services fail or stall, verifies the input link, platform and video response. | A permitted TikTok video host. |
| TikWM | TikTok URL and an ID check for full-length links. | TikTok’s video host. |
| Jawad Tech | TikTok URL and checks for a video result. | TikTok’s video host. |
| BTCH | Instagram URL and a single successful media entry. | An approved RapidCDN download URL. |
| IrengCloud | Checks the TikTok URL or Instagram shortcode against the reply. | TikTok or Instagram delivery infrastructure, including approved intermediary file URLs. |
| IG Linker | Instagram post permalink and a single matching video. | Instagram’s file host or RapidCDN. |
| FxTwitter | Tweet ID and the single MP4 listed for it. | X’s video host. |
| VXTwitter | Post path, tweet ID and video attachment ID. | X’s video host. |
| Bluesky | The public post thread, author identity and video content ID. | The author’s Bluesky storage server. |
| FxBluesky | The post record and the video ID in its cache URL. | KittyKit uses the ID to get the original from Bluesky storage. |
| Slingshot | The public post and the author’s storage address in parallel. | The author’s Bluesky storage server. |
| ClipDrop | Public link and matching video details. | A Facebook, LinkedIn or Mastodon file, a Twitch clip, a Bluesky file identified from a playlist, or an Instagram video. For Instagram, KittyKit can verify and combine separate audio and video tracks locally. |
| Mastodon | Public status and video attachments. | The Mastodon.social file host. |
| PeerTube | Local video details including the publisher’s download setting. | An eligible MP4 on PeerTube.fr. |
| Wikimedia | Original file information for a Commons WebM page. | Wikimedia’s upload server. KittyKit converts WebM to MP4 on the device. |
| MakerTube, InfoSec Video and Pair 2 Jeux | Independent federated lookups for an exact public, downloadable PeerTube.fr video. | PeerTube.fr serves the file in each case. |
| Bluesky PDS | Resolves the author and asks their storage server for the post record. | The author’s verified Bluesky server, using the video content ID. |
| Mastodon batch | Uses the same publisher’s batch endpoint for the requested public status ID. | Mastodon.social’s file host. |
| Commons REST | Looks up the original file through the REST endpoint and verifies the file name. | The same Wikimedia upload host as the primary lookup. |
| Dropbox | The browser converts a single-file share address into a file request. It keeps the sharing key with Dropbox. | Dropbox directly. No race or third-party converter receives the link. |

### Storage and privacy

Dropbox supports older `/s/` and newer `/scl/fi/` file links in this build. Four desktop Chrome checks across both formats downloaded and decoded full MP4s. One also exported a local MP3. The [file hostname change](https://community.dropbox.com/en/discussion/720329/cors-error-on-forced-download-links) is unofficial and may stop working. Pasting a folder link or a page that needs sign-in cannot supply the video.

For Google Drive, KittyKit asks Google's file host directly for the file ID and passes along the optional sharing key. Three sample requests returned HTTP 403 without the browser permission header. This is why Drive has zero verified sources. A link that works in a signed-in tab can fail here. [Google documents browser downloads and authorized API access separately](https://developers.google.com/workspace/drive/api/guides/manage-downloads).

### Community backups and short links

KittyKit recognizes LinkedIn post shares under `https://lnkd.in/p/`. It strips the query and fragment and preserves the case of the share code. The parser also handles pasted Markdown links and trailing punctuation. For other recognized lnkd.in codes, the redirect must identify a full LinkedIn post before a video service gets the link. Unrecognized LinkedIn pages offer an edit action and never go to generic page discovery.

On platforms with a backup, the backup joins the race after eight seconds without a usable offer, immediately if all primary lookups fail, or on a failed transfer if still available. A late primary reply can still win. If a primary source offers a direct file but no bytes arrive within eight seconds, KittyKit cancels that transfer and tries the remaining sources, including the backup. Once bytes arrive, the normal 45-second inactivity limit applies. Server-side merge jobs have a separate 90-second preparation limit.

A backup may return the same publisher file as another source. Video Redes independently saved a silent LinkedIn video and two X videos in desktop Chrome. With the two primary LinkedIn sources deliberately blocked, Chrome obtained the same 720p address for a second, short LinkedIn share through Video Redes. Its media transfer was deliberately blocked. Both TikTok file checks returned HTTP 403, so the backup stays disabled for TikTok.

When no file is usable for a recognized short LinkedIn, TikTok, Reddit or Instagram share and at least one service has yet to try a transfer, the browser asks [Redirect Check](https://www.redirectcheck.org/api) and, if needed, [Domainee](https://domainee.dev/docs/free-apis/redirect-checker) to expand it. These services only receive the cleaned short link. KittyKit accepts the first redirect only if it is a full HTTPS post on the same platform. It strips tracking parameters and retries the lookups once, excluding sources that already attempted a file transfer. These helpers do not count as video sources. Storage links and arbitrary web pages never enter this process.

## What happened to the eight shortcuts?

The first directory had eight link shortcuts that returned a page without an observed framing block. Five failed the later background browser checks and three had usage restrictions. None of those eight qualified as a background video source. The old embedded view could display provider advertising. It stays disabled.

| Old shortcut candidates | Reason for exclusion |
| --- | --- |
| DropIG, IGDown, YInstagram, TikSaveTok, SaveVideo.net | Chrome could not read the background response |
| TikLook, Anubis Tools, IGStoryView | Limits on automation or integration |

YouTubePrint was also checked separately. Its shortcut and destination blocked background access. A later trial listed four options for Instagram and four for TikTok. FFX and Ssave appeared on both lists. YouTube had only FFX in that trial.

## Latest checks

The seven additional backup routes each passed two independent desktop Chrome checks. Each check opened the preview, saved a file and decoded it to the end. Instagram and TikTok both had audio on both samples. The two existing YouTube providers also passed two checks each. No additional YouTube provider passed. Some candidates returned metadata but failed at the file step. Reddit’s tested alternatives failed, omitted cross-origin permission or supplied only archived metadata. A historic post record does not prove the post is still public.

For the reported LinkedIn short share, all three services pointed to a 720p LinkedIn MP4. A normal GET returned HTTP 200 with browser read permission, while a HEAD probe failed. With FFX and ClipDrop disabled, Chrome selected Video Redes. The file request was intentionally blocked for that check. A different silent LinkedIn sample downloaded and decoded all 4,019 frames.

In the preceding desktop Chrome checks, FFX and Video Downloader API on X and ClipDrop on Mastodon each saved two complete MP4s on their own. Video Downloader API had timed out in an earlier check. With all matching lookups enabled, the same four posts saved successfully. Four selected Dropbox videos also downloaded and decoded, and one exported to MP3 locally. These 14 MP4 saves cover eight distinct videos. The samples were chosen to exercise the new paths, so the results do not predict success rates for arbitrary links.

In an earlier round, nine additional platform and service combinations each saved two complete MP4s in isolation in desktop Chrome. With all eligible sources enabled, both public samples on YouTube, Instagram, TikTok, X, Bluesky and LinkedIn passed the preview and file checks. Four local MP3 exports passed decoding. The YouTube countdown contains a silent audio track. The Instagram, TikTok and X exports had measurable sound.

- **Instagram** — FFX and IG Linker resolve Reel shortcodes through the public `/p/{shortcode}/` permalink. Their `/reel/` lookups failed on some samples. The app only accepts reviewed file hosts. In a third, header-only check on DhQhXNvtGjb, both services reported 4,492,142 bytes and permitted browser reads. No copy of that Reel was saved. Several providers can return the same RapidCDN address. The [dlsta](https://github.com/mahimmazidul/dlsta#api) service failed the third lookup for both URL forms.
- **TikTok** — IrengCloud returned playable video on both browser GETs despite an earlier error on a HEAD request. Video Downloader API reports formats first. Only a winning request asks for the specific H.264 MP4 with audio. Some TikTok sources use the same publisher CDN.
- **Bluesky** — FxBluesky, Slingshot and ClipDrop identify the public record or video blob. KittyKit checks the author and file ID before retrieving the [publisher’s original](https://docs.bsky.app/docs/api/com-atproto-sync-get-blob). All five routes depend on publisher storage. Slingshot resolves its own identity document. Other lookups can share a PLC directory request during the same race.
- **X and LinkedIn** — WebDownloader merged X video and audio on both samples. ClipDrop returned both LinkedIn MP4s from the same delivery host used by FFX. One LinkedIn file genuinely lacks an audio track.
- **YouTube** — Two services passed. [Grabzy](https://grabzyonline-youtube-mp3-api.hf.space/openapi.json) returned matching details but hit a daily quota at the video step. [YTDL Neww](https://ytdl-neww.vercel.app/docs) returned formats, then Chrome blocked the file redirect. The [paejal service](https://github.com/paejal/ytdl-api) reported a conversion error on both examples. These candidates remain disabled.

### YouTube follow-up

Both enabled sources passed a repeat check in desktop Chrome with the other source disabled. Each saved the two [YouTube sample videos](../src/sources/video-routes.json) as complete H.264 MP4s with AAC tracks. Both countdowns are silent. A separate [30-second test tone](https://www.youtube.com/watch?v=nHV42iRGwPc) produced a decodable MP3 with a measurable signal through each source. The samples establish that these paths worked during the check. Availability can vary by region, video and time.

[FFX](https://github.com/devyasinx/free-video-downloader-api) handles the lookup and delivers the video from its server. Its browser tester and API count as one source. FFmpeg runs in KittyKit to extract audio from the received file. The app contacts no other provider for this conversion.

| Other candidate | Why it stayed disabled |
| --- | --- |
| [Coral](https://yt-api-coral.vercel.app/) | Recognized both clips. Its MP4 endpoint returned HTTP 500 on both. |
| [PlusKing](https://github.com/creasydude/ytdl) | Matched both titles. Both MP4 requests failed with an upstream Loader.to error. |
| [I Want YT](https://github.com/VecetyP/I-Want-YT) | Matched both clips. The first 360p file request returned a bot check. |
| [Koutube](https://github.com/iGerman00/koutube/blob/main/API.md) and [Vidtug](https://github.com/alexua99/web-video-download-app) | Both found the clips. Their responses lacked the CORS header that lets KittyKit read the results. |
| [LocalDrop](https://github.com/maheshp2002/mac_tube_download/blob/main/app/api/download/route.ts) | Both lookups matched. The first MP4 request returned HTTP 422 with an upstream Cobalt rate limit (429). |
| [Video Redes](https://github.com/corbaz/video-redes) | Both lookups matched. Chrome received HTTP 500 without a readable response on the direct MP4 route. |
| [MediaFlow](https://github.com/sam-eer31/youtube-media-downloader) | Both titles matched. The provider accepted a 720p job, then reported failure at 10% with “API Error: Gone”. |

### Cobalt and FFX

[Cobalt](https://github.com/imputnet/cobalt/blob/main/docs/api.md) is open-source server software. The project asks other apps to use their own instance or obtain permission from the host. No reviewed Cobalt host met all three conditions of permission for integration, anonymous browser access and a verified YouTube download. One website can use multiple servers. A site address alone does not establish an independent source.

In a snapshot of [cobalt.directory](https://cobalt.directory/), 11 of 25 endpoints passed the directory’s YouTube check. Six reported an estimated size and five lacked size verification. All 11 advertised Turnstile. Meowing’s [Eulogy](https://cobalt.directory/instance/2982e7a2d3) and [Nuko](https://cobalt.directory/instance/f853971225) passed that check. [Yuuri](https://cobalt.directory/instance/2a8d9ec8d2) failed. The public status responses were checked directly. No video was submitted to these hosts.

The [video registry](../src/sources/video-routes.json) enables FFX for YouTube, Instagram, Reddit, X, Bluesky, LinkedIn, Mastodon.social, Wikimedia Commons and Twitch clips. One TikTok sample failed because Chrome blocked a redirect to the file. FFX stays out of the TikTok race.

## From link to download

1. KittyKit extracts the URL from paste or share text. For a recognized public post, it removes tracking parameters and starts the primary metadata lookups at once on the user's device. Each service can see the link or ID and the IP address. Network requests omit login credentials and referrers.
2. The first valid offer wins. A service must supply an approved HTTPS video address or a checked MP4 format and a separate download endpoint. KittyKit cancels other browser requests and asks only the winner for media. There is no stored speed ranking. Cancellation cannot guarantee that a remote service stops work it already started. After a transfer failure, the browser automatically tries sources that have yet to fail. A partial transfer can consume data even if the file is discarded. **Retry** restarts the full lookup once options run out. A new share always uses the whole eligible list.
3. Other public sites go directly to the publisher. KittyKit can read direct files, finite supported unencrypted HLS streams and some pages that declare an accessible video in HTML, Open Graph or JSON-LD. If the page declares no media, KittyKit also looks for ordinary links or enclosures whose paths end in MP4, M4V, MOV, WebM or M3U8. A page with multiple videos or an external file host can prompt for confirmation. No page scripts, ads or frames from the publisher are loaded. A browser access restriction, login requirement, unsupported stream or expired link can prevent a preview.
4. The browser checks file type and playback. Larger transfers use temporary browser storage when available. An MP4 must contain a video track and intact outer boxes. Small compatible clips can convert to MP4 automatically. With larger playable files, select a format to convert locally with FFmpeg. No file is saved automatically.
5. Selecting MP3 extracts an embedded audio track locally with FFmpeg. If the copy has no audio track, the menu offers MP3 only when the same winner advertises separate audio. KittyKit fetches and verifies that file when selected. **Try another source for audio** starts one more race on request. The current MP4 remains available if the next file has no audio or the transfer fails. A silent track can produce a silent MP3.

## WebDownloader requests

KittyKit uses [the public two-step API](https://save.brianrianrehan.com/docs). For video, the initial POST to `/api/v1/info` must advertise an MP4 video track. For YouTube, TikTok, Dailymotion, Facebook and Pinterest, KittyKit checks the video ID. Facebook may omit track flags on progressive MP4s marked `sd` or `hd`. Those entries also require a positive duration. For Instagram the service can return an internal item ID. For X it reports a media ID, so KittyKit checks the thumbnail path for that ID and requires an audio offer. This cannot independently confirm the original tweet ID. Only a winning video source receives a second POST to `/api/v1/download`, for a binary MP4, preferring 720p or the best available quality for Facebook.

WebDownloader can take 80 seconds to return the file. KittyKit hides the early restart button during that transfer. HTTP 409 can mean the same URL is already queued from this IP or the file is still being prepared. KittyKit tries remaining sources first. If none succeeds, it retries the refused request once after 30 seconds, respecting a longer visible `Retry-After` up to 60 seconds. Longer delays require a manual retry. Leaving the preview cancels the countdown. HTTP 425 means a job exceeded the wait window, so KittyKit does not resubmit it automatically.

## What was checked

The directory contained 6,470 distinct URLs across 2,614 hostnames and 99 topic labels. These include language variants and tools for images, documents and other tasks. Desktop Chrome screened the addresses for cross-origin access. Of 887 readable HTTP 200 responses, 886 were HTML and one returned thumbnail data. The other entries had 5,387 origin errors, 58 timeouts and 138 other outcomes including one skipped on a rate-limited host. The page screen did not upload a post to every website or establish that every possible endpoint was discovered.

The separate source checks used live metadata and media requests, including publisher endpoints outside the directory. Each primary combination had to save two distinct video samples with the other services disabled. The separate community backup checks are described above. The desktop checks decoded a preview frame, clicked Download and decoded the saved video to its final frame with FFmpeg. Earlier Bluesky redirects required a fix to check the final host and blob identity. A repeat then passed on both services. The first X check through FFX failed on one of two samples. After validating both the signed FFX delivery URL and RapidCloud response, a new isolated run saved both X videos. [DownloadGram](https://downloadgram.org/) describes automatic conversion on submission and [Ssave](https://github.com/ssavecc/ssave-mcp-server#rate-limits-free-tier) hit a quota during testing. Neither is enabled.

The HTML runs from disk. The browser checks for the PWA used local assets under a simulated HTTPS origin with real requests to providers. These are desktop checks on a small public sample. They cannot establish future availability, phone compatibility, provider permissions for commercial use or support for every post. Use only media you have permission to save and review each service's terms before public deployment.

## Failure handling and public file links

KittyKit only contacts services listed for the matching platform. It checks the downloaded bytes before enabling Save. An HTML error, a thumbnail or a missing track where audio was promised cannot win. Only one selected attachment is fetched from a gallery.

- Reddit post URLs, galleries and short shares use FFX. A full post ID differs from a video ID. For a bare public `v.redd.it` clip, KittyKit reads the publisher’s DASH manifest directly. Only complete MP4 files under that exact clip are eligible. A failed rendition can fall back to the next declared size. Protected, live and multi-period streams are excluded. Signed `packaged-media.redd.it` MP4 links retain their query strings.
- FxTwitter and VXTwitter can return X photos as well as videos. Bluesky can request a single verified record through the public posts endpoint if the thread endpoint is unavailable. Slingshot and the author’s PDS can supply original image records as well. Mastodon checks public photo and video attachments.
- GitHub file pages use the raw file host and, if unavailable, the public [Contents API](https://docs.github.com/en/rest/repos/contents#get-repository-content). Commons file pages can use the publisher’s REST file lookup if the first lookup is unavailable. Imgur and GIPHY single-item shares go directly to their respective media hosts.
- A readable web page can expose an actual attachment through a download link, media tag, PDF object or structured media data. KittyKit does not run that page’s scripts, archive the site or accept a login page as a file. The uploader can share a PDF copy when an Adobe Scan viewer hides the original.
- [Downr](https://downr.org/), RapidSave, RedditDL, RDSave and DL-Reddit are not automatic providers. Their public web pages did not yield a confirmed browser interface that KittyKit can use. The app never submits users’ links to those pages.

### Deployment switches

The default production build uses FFX and has no Cobalt host. Build with `VITE_KITTYKIT_DISABLE_FFX=1` to remove FFX lookups from the video app and its active directory. Historical totals remain visible. In that build ordinary Reddit posts require another approved provider. Direct clips still work.

Only set `VITE_KITTYKIT_COBALT_ORIGIN` to an HTTPS origin whose operator has explicitly approved this app and permits anonymous cross-origin JSON requests from KittyKit. Do not put secrets in Vite configuration. Enable the Cobalt source counter in the database rules when activating it. The optional integration accepts same-origin tunnel results and restricted Reddit media links. A synthetic test checks the adapter without contacting community hosts.

### Repeating the live checks

Build the PWA first. These opt-in tests contact real providers using public samples. They disable app analytics, discard downloads and print the hostname, outcome, size and time. A nonzero exit means at least one sample failed. Some samples intentionally cover unsupported sources. Use `--production` to test the deployed app.

```sh
node scripts/check-live-sources.mjs --live
node scripts/check-live-sources.mjs --live --webkit
node scripts/check-live-sources.mjs --live --fail-first GitHub CommonsPhoto XPhoto X Bluesky TikTok Instagram PeerTube Mastodon Twitch LinkedIn YouTube
node scripts/check-live-sources.mjs --live --fail-first --pair2jeux PeerTube PeerTubeSecond
VITE_KITTYKIT_DISABLE_FFX=1 npm run build
node scripts/check-live-sources.mjs --live --no-ffx YouTube Instagram X Twitch LinkedIn Mastodon Bluesky RedditClip
npm run build
```

The [latest checks](source-checks.md) are a snapshot of the tested posts. A provider can change availability by region, browser or post.
