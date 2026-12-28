# How KittyKit works

[README](../README.md) · [File guide](guide.md) · [MCP](../mcp/README.md) · [Release checklist](release.md)

One checkout has two entry points. The web app opens files. The MCP tools prepare a handoff or clean supplied captions. You can run the web app without an MCP server.

```mermaid
flowchart TD
  S[Share sheet or pasted link] --> B[Browser]
  L[Local file] --> P[Preview and file tools]
  A[Assistant] --> M[Local stdio or hosted MCP]
  A -->|Local download tool or CLI| T[Packaged local app]
  T -->|Public post or ID| R
  T -->|Verified file| F[Chosen folder]
  F -->|Optional event| W[Counter Worker]
  W -->|Guarded updates| C[Firebase]
  M -->|Subtitle text| A
  M -->|User opens preview link| B
  B -->|Optional event| W
  B -->|Direct URL| H[Publisher or file host]
  B -->|Public link or ID| R[Matching providers]
  R -->|File offer| B
  B -->|Selected offer| H
  H -->|File bytes| P
  P -->|User chooses| D[Save or share]
```

## Follow one link

1. [The entry point](../src/main.ts) starts the page and checks incoming shares. Android’s installed share target posts to the [service worker](../src/sw.js). An iPhone Shortcut or MCP link carries text in a URL fragment. [The receiver](../src/sharing/platform.ts) finds one address in the supplied fields and handles encoded links.
2. [The source layer](../src/sources/) recognizes supported posts, file hosts and ordinary web pages. Some publishers serve a file directly. A social link can trigger several lookups. [The registry](../src/sources/video-routes.json) describes each platform’s sources and backups. [Build switches](../src/sources/active-routes.ts) control the optional routes.
3. [Retrieval](../src/sources/retrieve.ts) and [file checks](../src/files/files.ts) turn readable responses into a file. A candidate can fail even after a provider returns a URL. For provider-specific behavior and recovery, see [the routing guide](providers.md).
4. [Preview](../src/files/preview.ts) coordinates readers and exports. A still image or short playable sample can appear before the transfer finishes. **Download** becomes available after the original passes validation. Closing a preview cancels work and releases temporary resources.
5. [The analytics layer](../src/analytics/) distinguishes opens, provider attempts and download actions. See [what gets counted](analytics.md). The public leaderboard and detailed reports have different audiences.

## Where to change things

| Area | Responsibility |
| --- | --- |
| [index.html](../index.html), [public](../public/) | Web shell, styles, artwork, manifest, licenses and isolated measurement page |
| [src/ui](../src/ui/) | Kitty’s interactions, menus, dialogs, setup, static page content and search metadata |
| [src/sharing](../src/sharing/) | Parse incoming text, share the app or send the selected file |
| [src/sources](../src/sources/) | Recognize links, query publishers and providers, validate offers, select backups |
| [src/files](../src/files/) | File input, preview lifecycle, type detection, streaming, storage, ZIP and compression |
| [src/media](../src/media/) | Player, waveforms, video processing, AV1 decoding, audio, captions and speech workers |
| [src/documents](../src/documents/) | PDF, Markdown, text, tables, Office previews and document exports |
| [src/analytics](../src/analytics/) | Event fields, preferences, live counters, periods and charts |
| [mcp](../mcp/) | Two shared tools, optional local file tools, browser setup guide and protocol tests |
| [scripts](../scripts/) | Build steps, local server, browser checks, artwork generation and release verification |
| [trial](../trial/) | Separate experiments. The public build does not deploy these handlers. |
| [design](../design/), [launch media](media/) | Design reference and the original phone demos |

## Build boundaries

The root npm lockfile covers the app and the MCP workspace. Each has its own TypeScript configuration. Vite bundles the browser code. [The cache step](../scripts/cache.mjs) prepares the static pages, assets, optional signed workflow and service worker. [The last step](../mcp/scripts/pages.mjs) writes `_worker.js` and `_routes.json` to `dist/`. The Worker handles `/mcp` and the address-bar prefixes listed in the route manifest. A prefixed address reaches Cloudflare. A tiny page with caching and referrers disabled moves it into the existing share receiver. The Worker never requests the destination. Ordinary requests use the static site. Launch clips and developer docs stay outside the web build.

The app works with a plain static host if you omit the two Worker files. Configure clean URLs, the correct response headers and HTTPS for installed sharing. The [classic edition](classic.md) has separate commands for experiments and a laptop helper. It shares the same output directory, so rebuild the normal app before release.

## Data and storage

Opening a local file doesn’t send its contents to a lookup service. Browser codecs, workers and temporary device storage do the processing. First use of speech recognition can download a model. Quotas, memory, available codecs and media size vary between devices.

A URL lookup is online. A provider may relay the entire file, and a provider and a file host can be the same service. The KittyKit Worker never participates in the transfer. The opt-in stdio process can also download a public direct file or open the local app in a disposable browser for conversion. Neither operation calls the hosted MCP endpoint. An assistant that calls the hosted endpoint sends its request to Cloudflare. A user who clicks the result then starts a separate browser request. The [source directory](sources.md) and [MCP guide](../mcp/README.md) spell out those boundaries.


## Local assistant downloads

The [local runner](../mcp/src/local/media.ts) uses a build of the same app that ships to the site. The [catalog build](../mcp/scripts/catalog.mjs) imports the shared post parser and route registry. The [transport](../mcp/src/local/transport.ts) streams public HTTPS responses to a fresh Chromium context with browser networking blocked. The normal app evaluates offers, retries providers, verifies tracks and performs requested conversions. Direct original downloads can stream straight to disk. The CLI and stdio share a single file action. No public listener is opened.

Adding a web platform requires a matching [integration fixture](../mcp/scripts/smoke-platforms.mjs). CI compares the registry to the fixtures and checks actual saved bytes and increments. A new UI feature or format still needs a tool schema and a test before assistants can request it by name.
