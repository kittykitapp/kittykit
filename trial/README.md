# Source experiment

The regular web build and standalone file never start this experiment. The hosted trial reads redirect headers on Cloudflare. The local trial reads them in Node on the same device. Neither can control a separate downloader's HTML form from the KittyKit tab.

After a full public Instagram post or Reel URL, or a full TikTok video URL, KittyKit shows the sites involved. **Find & Preview** shares the normalized post path with the reader. It strips query strings and fragments, but the path identifies the post and can include the account name. Anyone who receives that path can potentially log it. Only submit public posts you have permission to save.

The reader visits the selected site's published direct-media link without browser cookies and checks at most two redirects. It only returns an eligible HTTPS file location, never the file body. The client makes an anonymous HEAD request to the media host and downloads from that host. The file has to pass size, MIME, complete byte count and native decode checks before the normal preview and save controls appear. This can verify a playable file, but cannot prove its authorship or that a third party returned the right post. The trial handles one asset per post. The input cap is 256 MiB.

| Build | Instagram candidates | TikTok candidates |
| --- | --- | --- |
| Local trial | [OGInstagram](https://github.com/seirenkr/OGInstagram), [InstagramFix](https://instagramfix.com/) | [fxTikTok](https://github.com/okdargy/fxTikTok), [TikTokFix](https://tiktokfix.com/) |
| Pages trial | OGInstagram | fxTikTok |

The candidate list describes what can be checked. It does not guarantee that a provider will return a usable file. The two Fix domains refused requests from Pages, so the hosted version has no second candidate. On loopback, the client randomizes the order and tries the next provider only after a missing, unreachable or invalid result. An explicit access denial, sign-in request or rate limit ends the attempt. There is no automatic YouTube route, hidden iframe, CAPTCHA handling or general URL relay. Browser automation of arbitrary downloader pages would require a separate browser or cooperation from the site.

## Running the experiment

- Run `npm run router` with Node 22.18+ to serve the local test at `http://127.0.0.1:8797/`. Only the local build should run on this port. Stop the process with Ctrl+C.
- Run `node trial/build.mjs --router` to build the separate Pages preview. Only POST requests to `/source` can reach the redirect reader. The preview has no analytics, shared counter or offline cache. A per-isolate burst limit is only a test safeguard. Do not treat it as an account-wide budget or evidence of capacity.
- Run `npm run test:router` with Playwright Chromium installed. The suite uses controlled responses and a silent clip generated locally. It covers a missing first source, invalid media, byte-exact saving from the next source, cancellation and blocked requests. It never calls a real provider.

Get provider approval for any production integration and agree on traffic limits before sending public traffic. A browser-only version would require a site that permits cross-origin access to the entire redirect chain or explicitly sends the file back to KittyKit.
