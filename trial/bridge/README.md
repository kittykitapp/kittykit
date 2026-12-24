# Sending a video to KittyKit from another site

[Try the silent clip](https://handoff.kittykit-direct-trial.pages.dev/#handoff). Two KittyKit preview sites run this example. The sender serves a four-second MP4 from its own origin. It has no access to social platforms. The main site and source routing experiment do not load this integration.

Cobalt's [public web client](https://github.com/imputnet/cobalt/blob/main/web/README.md#link-prefill) accepts prefilled links. Returning a file requires code running on a participating operator's site. The [official client](https://github.com/imputnet/cobalt/blob/main/web/src/lib/api/saving-handler.ts) does not implement this protocol. Ask the operator before connecting a project to an instance, as described in the [Cobalt documentation](https://github.com/imputnet/cobalt/blob/main/docs/api.md).

## What the browser does

1. The user chooses Connect. KittyKit opens the partner's dedicated page in a sandboxed frame with no referrer. Loading this page exposes network information, including the user's IP address, to the operator.
2. KittyKit sends a `hello` with the channel `kittykit/1` and a fresh request ID. It sends no post link at this stage. If no matching `ready` arrives within 5.5 seconds after load, the frame closes.
3. After a matching reply, KittyKit sends one `open` message with the canonical public link. An approved provider can see that link. Both pages verify origin, sender window, request ID and message order. Both use an exact target origin.
4. The provider sends a `file` message containing an MP4 Blob or an `error` without internal details. No tunnel URL, cookie or API key goes to KittyKit. The receiving page checks the size, media type and video decode before exposing Preview and Download. It cannot verify the provider's claim that the file matches the post.
5. Cancelling, navigating back or timing out removes the listener and the frame. A transfer can take up to two minutes. These limits are for the experiment.

## For a participating Cobalt operator

On a dedicated page, import `connectCobalt` from `cobalt.mjs` alongside `partner.mjs`. The operator provides the existing request function from their own application. For example, after the operator's normal access checks have succeeded, mount the following on the partner page.

```js
import {connectCobalt} from './cobalt.mjs'
const disconnect = connectCobalt('https://kittykit.example', 'https://files.example', request)
// Call disconnect() when the component unmounts.
```

Replace both example origins with the agreed origins. Restrict embedding with CSP `frame-ancestors` set to the exact KittyKit origin. Use the provider's usual authentication, rate limits and quotas. Interactive verification needs a visible, operator-approved flow. The message receiver cannot complete it. Keep secrets out of client code.

The optional adapter accepts one canonical YouTube video URL. It supports a single HTTPS MP4 tunnel at the configured origin and path `/tunnel`. The provider needs permission to read that response. Separate tracks, redirects, playlists, other types and files over 256 MiB are unsupported. The provider pays for any tunneled bytes. KittyKit's frontend never calls a hosted Cobalt API.

Build KittyKit after agreement with the operator using `KITTYKIT_PROVIDER=https://partner.example/share node trial/build.mjs --handoff`. The provider is fixed at build time. Never accept a frame or tunnel origin from a pasted URL. Leave the environment variable unset for the static demo.

## Verification

Run `npm run test:handoff` to build the test clip and exercise both origins with local responses. The operator test simulates a Cobalt response and checks rejection of a wrong tunnel host and denied request. The demo test checks exact saved bytes, origin and window mismatches, stale IDs, invalid video, timeout and cancellation.

Use `node trial/bridge/check.mjs --live` after deploying the matching preview builds. It checks the public demo using Chromium, WebKit and Firefox. The static sender in `output/edge/clip` and the frontend in `output/edge/site` belong on their own preview origins.
