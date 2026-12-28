# KittyKit for assistants

[KittyKit](../README.md) · [How it works](../docs/architecture.md) · [Privacy](https://kittykit.app/privacy)

If you’re already working in an assistant, you can hand a public post to KittyKit without copying the address again. Or give the assistant a subtitle file’s contents and get the dialogue back, one cue per line.

| Connection | What the assistant can do | Where the work happens |
| --- | --- | --- |
| Hosted HTTP | Prepare a preview with an optional format, or clean subtitle text | Cloudflare receives the tool input. Your browser retrieves the file when you open the link. |
| Default stdio | The same two tools | The tool runs on your computer. Opening the result still starts an online lookup. |
| [Stdio with a folder](#local-file-tools) | Both tools plus post downloads, direct files and exports | A local process writes new files only in the chosen folder. |

Want the actual MP4? Use the local tools. “Save this Reel” can then work without mentioning KittyKit by name. The assistant still decides when to use the tool. A web chat connected to the hosted endpoint can prepare previews and clean captions. The remote server has no access to your disk.

## Connect

### Hosted

[Registry manifest](server.json) · [Code license](LICENSE)

Use **Streamable HTTP** with the URL `https://kittykit.app/mcp`. Leave authentication empty. A [browser visit](https://kittykit.app/mcp) shows the setup guide. Clients send JSON-RPC over POST. A request for a standalone event stream receives HTTP 405.

If the server returns HTTP 429, wait the number of seconds in `Retry-After` before trying again. Each Worker instance allows 120 tool requests per IP address per ten-second window. It keeps up to 2,048 counters in memory and clears them when a new window starts. Clients behind the same gateway can share that allowance. The setup page, browser preflights and local tools are unaffected.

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

Use a dedicated folder without personal documents. A connected assistant can read supported files by name inside that folder and save new files there. You need a checkout of this repo, Node.js 22.14 or later, npm and a computer that can run Playwright Chromium. On Linux, install browser dependencies if prompted.

### Set up your client

Clone [KittyKit](https://github.com/kittykitapp/kittykit) and enter the folder.

```sh
git clone https://github.com/kittykitapp/kittykit.git
cd kittykit
```

Run one command at the root of the checkout. The setup script installs locked dependencies, downloads Chromium and builds both the website and the local tools. Close running jobs before updating. The default output is `KittyKit-files` in your home folder. Append `--folder "/path/to/exports"` to choose another directory. Append `--no-analytics` to disable counts.

| Client | Command | What happens |
| --- | --- | --- |
| Codex | `npm run setup:local -- codex` | Registers a user-level stdio connection through the Codex CLI and installs the skill in `~/.agents/skills/kittykit`. |
| Claude Code | `npm run setup:local -- claude` | Registers the local server with the Claude CLI and installs the skill in `~/.claude/skills/kittykit`. |
| Cursor or Claude Desktop | `npm run setup:local -- cursor` | Prints an `mcpServers` entry for your client settings. |
| VS Code | `npm run setup:local -- vscode` | Prints a `servers` entry for `mcp.json`. |
| Other stdio clients | `npm run setup:local -- stdio` | Prints the command and absolute arguments to use. |
| Agent Skills without MCP | `npm run setup:local -- skill` | Installs the [skill](../.agents/skills/kittykit/SKILL.md) and a folder-specific CLI helper. |

Merge printed JSON into existing settings. Restart your assistant and check you see `download_file`. Select the local connection when you want a file. The same server also includes `prepare_kittykit_link`, `captions_to_text` and `convert_file`. Some clients have short tool timeouts. Allow up to 300 seconds for large transfers.

Run `npm run update:local` in a clean checkout of the main branch to fast-forward, rebuild the local tools and refresh skills installed from that checkout. Restart the client. If you maintain your own branch, update it first, then rerun setup. Local installations run the version you built. No remote code is loaded on startup.

### Download a post

Ask “Save this public Reel so I can send the clip in our group chat.” Include the link. Try “Get the second image in this post” or “Extract the voiceover from my clip as MP3.” Check [platform coverage](../docs/providers.md) for restrictions. A private post or an unavailable source can still fail.

```json
{ "url": "https://commons.wikimedia.org/wiki/File:Simple_Lightning_Simulation.webm", "format": "mp4" }
```

Use `format` of `original` (default), `mp4` or `mp3`. Posts use the web app’s verified output. This can include remuxing or transcoding to MP4. Set `item` to the gallery position, starting at 1. The first item is the default. A requested format or item must exist for the tool to succeed.

### Without an MCP client

After setup, run the CLI with an existing folder. For an agent that supports skills, the installed helper already knows that folder.

```sh
npm run get -- 'https://commons.wikimedia.org/wiki/File:Simple_Lightning_Simulation.webm' --folder . --format mp4 --no-analytics
```

For manual stdio configuration use `node /absolute/path/to/kittykit/mcp/dist/stdio.js --folder /absolute/path/to/exports`. Add `--no-analytics` to that argument list for a private counter setting.

### What leaves the computer

The local runner may send a public link or post ID to several sources. Providers and file hosts see network requests and can relay media. It uses no browser profile or account cookies. On a successful save, Firebase receives an increment for the public domain, source, total, entry method, file formats, hour and day plus normal connection information. The counter payload has no filename, URL path or user ID. Local counts use a separate setting from website cookies. Set `KITTYKIT_ANALYTICS=off` or `DO_NOT_TRACK=1` in the server environment, or use the flag above. Conversions, failures and preview link creation never add a count. An unavailable counter does not roll back a saved file.

| Tool | Example input | Behavior |
| --- | --- | --- |
| `download_file` | `{"url":"https://example.org/photo.png"}` | Streams a direct file or runs the packaged app to select, verify and save an attachment from a supported public post. |
| `convert_file` | `{"file":"photo.png","format":"webp"}` | Opens the named file in a fresh, offline instance of the built web app, then saves a new export. |

Use the returned filename for the next step. The tools return the new name and byte count. Original files stay in place. Names are generated to avoid overwrites. There is no tool to list a directory, remove a file, run a command or upload a local file.

- Pick `png`, `jpeg` or `webp` for images. Video and audio options include `mp4` and `mp3` when the input and codecs allow them. Choose `compress` for a smaller copy. If the original is already smaller, the tool reports that no new copy was made.
- For a supported PDF, `split` creates a ZIP of pages and `page-png` exports the first page. `text` uses the PDF text layer or available document preview. Open the website to select specific pages or review a long document.
- Only ordinary files directly inside the folder are eligible. Paths, hidden files and symbolic or hard links are rejected. One job runs at a time with a five-minute deadline. The runner limits individual files to 1 GiB and checks public network addresses again on redirects. The source pipeline allows 2 GiB across attempts and up to 128 requests per job. These limits apply to the local MCP tools.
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
| `npm run smoke:files -w mcp` | After building and installing Chromium, exercise the opt-in tools with a temporary folder, a PNG, a two-page PDF, generated silence and synthetic responses for every web platform. Run `node mcp/scripts/smoke-files.mjs --live` from the repo root for a public RFC too. |
| `npm run test:videos` | Open an MCP-generated handoff in a mobile browser fixture and verify the original URL |

[server.ts](src/server.ts) registers the tools and Zod schemas. [handoff.ts](src/handoff.ts) and [captions.ts](src/captions.ts) contain the transformations. [stdio.ts](src/stdio.ts) and [worker.ts](src/worker.ts) use the same server factory. [pages.mjs](scripts/pages.mjs) packages the HTTP entry after the static build.

Hosted requests are stateless. The HTTP handler accepts POST and CORS preflight on `/mcp`, limits request bodies to 1 MiB and marks responses `no-store`. It checks browser origins and accepts clients that omit Origin. A public endpoint needs monitoring and rate controls at the edge. Never rely on CORS as authentication. See the [release checklist](../docs/release.md).
