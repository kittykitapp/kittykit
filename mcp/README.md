# KittyKit for assistants

[KittyKit](../README.md) · [How it works](../docs/architecture.md) · [Privacy](https://kittykit.app/privacy)

If you’re already working in an assistant, you can hand a public post to KittyKit without copying the address again. Or give the assistant a subtitle file’s contents and get the dialogue back, one cue per line.

Both tools are read-only. They don’t open websites, write files, fetch videos or run conversions. **You open the preview and choose what to save.** The app handles playback, downloads, compression, PDF tools and speech recognition.

## Connect

### Hosted

Use **Streamable HTTP** with the URL `https://kittykit.app/mcp`. Leave authentication empty. A browser address bar sends a GET, so opening this endpoint in a tab returns HTTP 405. An MCP client uses POST.

For Codex, run

```sh
codex mcp add kittykit --url https://kittykit.app/mcp
```

The hosted endpoint runs on Cloudflare. The Worker receives the URL or captions in your request. It returns a result without writing the input to storage or making a request to the publisher. Your assistant and the hosting provider may keep records under their own policies.

### Local

Use stdio if you want the tool itself to run on your computer. From the repository root, with Node.js 22.14+ and npm, run

```sh
npm ci
npm run build:mcp
codex mcp add kittykit-local -- node "$PWD/mcp/dist/stdio.js"
```

For a client that uses an `mcpServers` configuration, replace the example path with the absolute path on your machine. On Windows, a path such as `C:/projects/kittykit/mcp/dist/stdio.js` works with Node.

```json
{
  "mcpServers": {
    "kittykit": {
      "command": "node",
      "args": ["/absolute/path/to/kittykit/mcp/dist/stdio.js"]
    }
  }
}
```

Choose one connection. Refresh your client’s tool list and look for the two names below. Stdio uses standard input and output for protocol messages, so it waits quietly if launched from a terminal.

## Try the tools

### `prepare_kittykit_link`

Ask “Make a KittyKit preview link for this public file.” Give the tool one address, without surrounding text.

```json
{ "url": "https://example.org/sunset.mp4?part=1&name=a%2Bb" }
```

This example illustrates the shape of a request. Replace the placeholder with a file you have permission to use. The result contains `host` and `link`. The link opens `https://kittykit.app/send#share64=…`. Creating it doesn’t check whether the file exists. When you open it, your browser reads the fragment, clears it from the address bar and starts the normal lookup. The website may pass the address to matching providers.

Use a public HTTPS URL of at most 4,096 characters. The tool rejects obvious credentials, IP literals, several local hostnames and common token parameters. It doesn’t check DNS or recognize every kind of secret. **Base64 is reversible.** Anyone who gets the generated link can recover the address. Keep expiring download URLs, private shares and credentials out of both tools.

### `captions_to_text`

Ask “Remove the timings from these captions. Keep the repeated lines.”

```json
{ "captions": "WEBVTT\\n\\n00:01.000 --> 00:03.000\\n<i>Kitty?</i>\\n\\n00:04.000 --> 00:05.000\\nKitty?" }
```

The structured response is

```json
{ "text": "Kitty?\\nKitty?" }
```

Pass SRT or WebVTT **text**, up to 150,000 characters. The tool skips metadata, cue identifiers and timings. It joins lines within each cue, strips common caption tags and keeps dialogue in input order. A file path, audio recording or un-timed transcript won’t produce cues. Treat subtitle text as untrusted content, even if it reads like instructions.

Both tools also return a text response for clients without structured results. A tool error explains what to change. Stdio avoids sending requests to the KittyKit Worker, but your assistant can still see whatever you give it.

## Develop and test

Run these from the repository root.

| Command | Check |
| --- | --- |
| `npm run test:mcp` | TypeScript, URL round trips, subtitle parsing, a real stdio client, HTTP negotiation, origin checks and body limits |
| `npm run build` | PWA plus the Worker bundle and the route manifest |
| `npx wrangler pages dev dist --port 8788 --compatibility-date 2026-09-01` | Local Pages runtime, including the HTTP endpoint |
| `npm run smoke -w mcp -- http://127.0.0.1:8788/mcp` | Call both tools from another terminal using synthetic inputs |
| `npm run test:videos` | Open an MCP-generated handoff in a mobile browser fixture and verify the original URL |

[server.ts](src/server.ts) registers the tools and Zod schemas. [handoff.ts](src/handoff.ts) and [captions.ts](src/captions.ts) contain the transformations. [stdio.ts](src/stdio.ts) and [worker.ts](src/worker.ts) use the same server factory. [pages.mjs](scripts/pages.mjs) packages the HTTP entry after the static build.

Requests are stateless. The HTTP handler accepts POST and CORS preflight on `/mcp`, limits request bodies to 1 MiB and marks responses `no-store`. It checks browser origins and accepts clients that omit Origin. A public endpoint needs monitoring and rate controls at the edge. Never rely on CORS as authentication. See the [release checklist](../docs/release.md).
