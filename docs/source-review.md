# KittyKit source review

Reviewed December 26, 2026 for the link-sharing build. The [platform registry](../src/sources/video-routes.json) has 48 routes across 14 platforms and 25 source names. There are one to six routes per platform. Some share infrastructure. Opening one post can send the address to several services, including services that lose the race. File Info identifies the winner. The [privacy directory](../src/ui/pages.ts) lists the possible recipients, by platform.

## What the published policies say

| Service | What matters for KittyKit |
| --- | --- |
| [WebDownloader](https://save.brianrianrehan.com/legal) | Describes operational records, temporary media handling and cleanup. Automated clients must use its documented interface and observe limits. Availability and file quality can change. |
| [ClipDrop privacy](https://clipdrop-ten-sage.vercel.app/privacy.html) and [terms](https://clipdrop-ten-sage.vercel.app/terms.html) | Describes a ten-minute in-memory cache of results and possible host access logs. API use must respect rights and reasonable request volume. |
| [TikWM](https://www.tikwm.com/privacy.html) | Its website policy describes minimal collection and excludes outside services. We could not verify a separate commitment covering all API and delivery hosts. |
| [Domainee privacy](https://domainee.dev/privacy) and [terms](https://domainee.dev/terms) | Describes request metadata and edge logs. Use only recognized short shares. |
| [Redirect Check terms](https://www.redirectcheck.org/terms) | Restricts abuse and attempts to evade service limits. We could not verify its privacy page. |
| [FxTwitter and FxBluesky](https://docs.fxembed.com/guide/faq/) | Project information about operational logging doesn't establish a deletion schedule for every deployment. |
| [Bluesky](https://bsky.social/about/support/privacy-policy), [Mastodon.social](https://mastodon.social/privacy-policy) and [Wikimedia](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy) | The official services publish their own policies. A lookup can also reach the [PLC directory](https://plc.directory/), an account's personal data server, its storage host or a separate instance. |
| [Dropbox](https://www.dropbox.com/privacy) and [Google Drive](https://policies.google.com/privacy) | The app sends a recognized storage identifier and sharing key directly to that storage provider. A key may grant access. |
| [Cloudflare](https://www.cloudflare.com/privacypolicy/) and [Firebase](https://firebase.google.com/support/privacy) | Website delivery and analytics are separate from file processing. See [analytics choices and reporting](analytics.md). |

## Where we could not establish a policy

The [routing guide](providers.md) and in-app directory link to public references. We did not find a reliable service-specific privacy and terms pair for [FFX](https://github.com/devyasinx/free-video-downloader-api), [BTCH](https://github.com/hostinger-bot/btch-downloader), [IrengCloud](https://apiku.irengcloud.com/), [IG Linker](https://dowdstagram.com/), [Jawad Tech](https://jawad-tech.vercel.app/), [Video Downloader API](https://huggingface.co/spaces/asdffdgdf/video-downloader-api/blob/main/README.md), [Void](https://ivoid.web.id/openapi.json), [Video Redes](https://github.com/corbaz/video-redes), [VXTwitter](https://github.com/dylanpdx/BetterTwitFix) or [Slingshot](https://slingshot.microcosm.blue/). Several sites were inaccessible during review. The repository owner and the operator of a deployed service may differ.

[PeerTube.fr](https://peertube.fr/about/instance) points to [Framasoft’s terms](https://framasoft.org/fr/cgu/). [Pair 2 Jeux](https://videos.pair2jeux.tube/about/instance), [MakerTube](https://makertube.net/about/instance) and [InfoSec Video](https://video.infosec.exchange/about/instance) are independently run. We could not confirm uniform rules for them. Delivery hosts such as RapidCDN and RapidCloud can receive file requests. Some publisher policies, including Instagram and TikTok, also limited access during review. Recheck links and service permissions before launch.

## Downlix comparison

[Downlix’s privacy page](https://downlix.xyz/privacy-policy) describes per-platform processing providers without naming them. Its [terms](https://downlix.xyz/terms-of-service) exclude automated requests. KittyKit does not send any requests to Downlix or assume a commercial relationship with its providers.

The Facebook beta uses the existing ClipDrop, Video Redes and WebDownloader integrations independently. [Facebook privacy](https://www.facebook.com/privacy/policy/) and [terms](https://www.facebook.com/terms.php) are in the app directory. Use only recordings you are allowed to save. No new server or provider credential is required.

## Product boundaries

- A public URL alone does not establish permission. See the [YouTube terms](https://www.youtube.com/t/terms), [Twitch terms](https://www.twitch.tv/p/en/legal/terms-of-service/), [Bluesky terms](https://bsky.social/about/support/tos) and the other platform links in Privacy. Review the [launch notes](copyright-and-launch.md), operator identity, rights contact, retention settings and [consent requirements](https://www.google.com/about/company/user-consent-policy/) with counsel.
- Original files have no fixed size cap in the default app. The browser needs enough free space to hold a transfer and enough memory to decode it. The app samples up to 4 MiB from a transfer for a still and a short muted preview. For GET responses advertising byte ranges, it may ask the same host for up to 2 MiB of trailing MP4 metadata. YouTube covers use just the recognized video ID on i.ytimg.com. Instagram covers from FFX are limited to the selected RapidCDN file host. A failed preview never enables a download or starts another provider job.
- Direct file links support common photos, audio, movies, PDF, ZIP, plain text, CSV, Markdown and JSON. ZIPs show names and sizes without extraction. Office Open XML files with a matching extension, content type and ZIP signature are download-only. These checks do not scan for malware.
- Test a new source with authorized fixtures, verify the returned media and matching ID, review operator terms and document the recipient before enabling it. Ten independent working sources per platform remain a goal.
