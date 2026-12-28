# KittyKit for assistants

[KittyKit](../README.md) · [How it works](../docs/architecture.md) · [Privacy](https://kittykit.app/privacy)

If you’re already working in an assistant, you can hand a public post to KittyKit without copying the address again. Or give the assistant a subtitle file’s contents and get the dialogue back, one cue per line.

| Connection | What the assistant can do | Where the work happens |
| --- | --- | --- |
| Hosted HTTP | Prepare a preview with an optional format, or clean subtitle text | Cloudflare receives the tool input. Your browser retrieves the file when you open the link. |
| Default stdio | The same two tools | The tool runs on your computer. Opening the result still starts an online lookup. |
| [Stdio with a folder](#local-file-tools) | Both tools plus direct downloads and file exports | A local process writes new files only in the chosen folder. |

**Sharing a post is different from downloading a direct file.** A post can require an interactive choice between attachments or sources. The assistant hands that step to your browser. The website also has features such as playback, phone sharing and speech recognition that have no MCP tool.

## Connect

### Hosted

Use **Streamable HTTP** with the URL `https://kittykit.app/mcp`. Leave authentication empty. A [browser visit](https://kittykit.app/mcp) shows the setup guide. Clients send JSON-RPC over POST. A request for a standalone event stream receives HTTP 405.

| Client | How to add it |
| --- | --- |
| [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) | In Connectors, add a custom connector and enter the server URL. |
| [ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) | Use the custom MCP option in Plugins or the workspace’s app creation flow, if available. |
| [Claude Code](https://code.claude.com/docs/en/mcp) | Run `claude mcp add --transport http kittykit https://kittykit.app/mcp`, then check `/mcp`. |
| [Cursor](https://cursor.com/docs/context/mcp) | Merge the server entry below into `.cursor/mcp.json`. |
| [VS Code](https://code.visualstudio.com/docs/copilot/customization/mcp-servers) | In the Command Palette, choose **MCP: Add Server**, select HTTP and enter the URL. |

```json
{
  "mcpServers": {
    "kittykit": { "url": "https://kittykit.app/mcp" }
  }
}
```

Web clients may require a particular plan, admin approval or explicit tool permissions. They can use a hosted endpoint only if they support remote MCP. A connection on your computer doesn’t automatically enable the same tools in a cloud session.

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

Refresh your client’s tool list. Both connections offer `prepare_kittykit_link` and `captions_to_text`. Stdio uses standard input and output for protocol messages, so it waits quietly if launched from a terminal.

## Local file tools

Choose a **dedicated work folder**. A client connected this way can read supported files in that folder by name and create new ones. Don’t point it at your home directory, shared folders, a checkout or a folder with private files.

From the root of this repo, run the following on macOS or Linux. The last line registers the tools in Codex. With a different stdio client, use the same Node entry point and arguments.

```sh
npm ci
npx playwright install chromium
npm run build
mkdir -p "$HOME/KittyKit-files"
codex mcp add kittykit-files -- node "$PWD/mcp/dist/stdio.js" --folder "$HOME/KittyKit-files"
```

On Windows, use absolute paths such as `C:/work/kittykit/mcp/dist/stdio.js` and `C:/KittyKit-files` in the client’s argument list. Refresh the tool list. With `--folder` you’ll see four tools. You only need one KittyKit connection.

| Tool | Example input | Behavior |
| --- | --- | --- |
| `download_file` | `{"url":"https://example.org/photo.png"}` | Streams a public HTTPS file to a new file. Requires a supported response type. A webpage, login or blocked server can’t supply a file this way. |
| `convert_file` | `{"file":"photo.png","format":"webp"}` | Opens the named file in a fresh, offline instance of the built web app, then saves a new export. |

Use the returned filename for the next step. The tools return the new name and byte count. Original files stay in place. Names are generated to avoid overwrites. There is no tool to list a directory, remove a file, run a command or upload a local file.

- Pick `png`, `jpeg` or `webp` for images. Video and audio options include `mp4` and `mp3` when the input and codecs allow them. Choose `compress` for a smaller copy. If the original is already smaller, the tool reports that no new copy was made.
- For a supported PDF, `split` creates a ZIP of pages and `page-png` exports the first page. `text` uses the PDF text layer or available document preview. Open the website to select specific pages or review a long document.
- Only ordinary files directly inside the folder are eligible. Paths, hidden files and symbolic or hard links are rejected. One job runs at a time with a five-minute deadline. The direct downloader limits transfers to 1 GiB and checks public network addresses again on redirects. These limits apply to the local MCP tools.
- Inspect downloads before opening them. File types reported by other sites can be wrong. A hosting provider sees normal network requests for direct downloads. Browser conversions load the local build with external requests blocked.

## Try the tools

### `prepare_kittykit_link`

Ask “I want to reuse the voiceover from my clip. Can you open it in KittyKit with MP3 selected?” Include the public link in your message.

```json
{ "url": "https://example.org/sunset.mp4?part=1&name=a%2Bb", "format": "mp3" }
```

Omit `format` to keep the original. You can request `mp3`, `mp4`, `png`, `jpeg`, `webp` or `compress`. When the file offers that choice, the browser prepares it. The user still decides whether to save it.

This example illustrates the shape of a request. Replace the placeholder with a file you have permission to use. The result contains `host` and `link`. The link opens `https://kittykit.app/send#share64=…`. Creating it doesn’t check whether the file exists. When you open it, your browser reads the fragment, clears it from the address bar and starts the normal lookup. The website may pass the address to matching providers.

Use a public HTTPS URL of at most 4,096 characters. The tool rejects obvious credentials, IP literals, several local hostnames and common token parameters. It doesn’t check DNS or recognize every kind of secret. **Base64 is reversible.** Anyone who gets the generated link can recover the address. Keep expiring download URLs, private shares and credentials out of both tools.

### `captions_to_text`

Ask “I’m turning my cooking tutorial into a recipe. Remove the timestamps from these subtitles and keep the instructions in order.”

```json
{ "captions": "WEBVTT\n\n00:01.000 --> 00:03.000\nToast the cumin.\n\n00:04.000 --> 00:05.000\nStir in the rice." }
```

The structured response is

```json
{ "text": "Toast the cumin.\nStir in the rice." }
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
| `npm run smoke:files -w mcp` | After building and installing Chromium, exercise the opt-in tools with a temporary folder, a PNG, a two-page PDF and generated silence. Append `-- --live` to fetch a public RFC as well. |
| `npm run test:videos` | Open an MCP-generated handoff in a mobile browser fixture and verify the original URL |

[server.ts](src/server.ts) registers the tools and Zod schemas. [handoff.ts](src/handoff.ts) and [captions.ts](src/captions.ts) contain the transformations. [stdio.ts](src/stdio.ts) and [worker.ts](src/worker.ts) use the same server factory. [pages.mjs](scripts/pages.mjs) packages the HTTP entry after the static build.

Hosted requests are stateless. The HTTP handler accepts POST and CORS preflight on `/mcp`, limits request bodies to 1 MiB and marks responses `no-store`. It checks browser origins and accepts clients that omit Origin. A public endpoint needs monitoring and rate controls at the edge. Never rely on CORS as authentication. See the [release checklist](../docs/release.md).
