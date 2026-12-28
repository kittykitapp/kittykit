<p align="center">
  <a href="https://kittykit.app/"><img src="docs/media/kitty.png" width="126" alt="KittyKit’s tabby with a heart-shaped nose"></a>
</p>
<h1 align="center">KittyKit</h1>
<p align="center"><strong>Share a link. Kitty fetches the file. 🐾</strong></p>
<p align="center">
  <a href="https://kittykit.app/"><img alt="Open KittyKit" src="https://img.shields.io/badge/kittykit.app-Open-DBFF44?style=flat-square&amp;labelColor=272231"></a>
  <a href="https://kittykit.app/setup"><img alt="PWA for iPhone and Android" src="https://img.shields.io/badge/PWA-iPhone_%2B_Android-FF83C3?style=flat-square&amp;labelColor=272231"></a>
  <a href="mcp/README.md"><img alt="MCP over HTTP and stdio" src="https://img.shields.io/badge/MCP-HTTP_%2B_stdio-AEBFFF?style=flat-square&amp;labelColor=272231"></a>
  <a href="CONTRIBUTING.md"><img alt="TypeScript and Vite" src="https://img.shields.io/badge/TypeScript-Vite-92E4D4?style=flat-square&amp;labelColor=272231"></a>
  <a href=".nvmrc"><img alt="Node 22.14 or later" src="https://img.shields.io/badge/Node-22.14%2B-DBFF44?style=flat-square&amp;labelColor=272231"></a>
</p>
<p align="center">
  <a href="https://kittykit.app/">Open the app</a> · <a href="https://kittykit.app/setup">Set up your phone</a> · <a href="docs/guide.md">File guide</a> · <a href="mcp/README.md">Connect an assistant</a> · <a href="CONTRIBUTING.md">Contribute</a>
</p>

Ever sent a friend a Reel and heard back, “I don’t have Instagram”? Open the share menu, pick **KittyKit** and check the preview. If Kitty finds the clip, you can send the video straight to your friend or save it for later.

<p align="center">
  <a href="https://kittykit.app/setup"><img src="docs/media/share-a-reel.gif" width="780" alt="An example Reel opens the phone’s share menu. Choose KittyKit, check the cat clip and tap Download."></a>
</p>

### Set up your phone

- **iPhone or iPad** · Open [Setup](https://kittykit.app/setup) in Safari. Download the shortcut, open it in Files and tap **Add Shortcut**. Next time, choose **Share → Send to KittyKit**.
- **Android** · Open [Setup](https://kittykit.app/setup) in Chrome. Install KittyKit and open it once. Pick **KittyKit** when you share a link from a compatible app.

### Already looking at the post in your browser?

Click the address bar, move to the very start of the link and type **`kittykit.app/`**. Leave the original `https://` in place. Press Enter.

<p align="center">
  <a href="https://kittykit.app/"><img src="docs/media/address-bar.gif" width="780" alt="Type kittykit.app/ before the full Instagram Reel URL, press Enter and download from KittyKit’s preview."></a>
</p>

This shortcut sends the full address, including its query string, to our web host. Use public links only. Keep private links, signed URLs and sign-in details out of it.

Already have the files? Drop them into [KittyKit](https://kittykit.app/) or tap **+**. You can save a voiceover as an MP3, make a clip small enough to send or pull a few pages out of a PDF on your device. Use files you own or have permission to save and share.

<sub>The [demos](ACKNOWLEDGEMENTS.md#demo-clips) use sample posts and an illustrated share menu. The previews come from KittyKit. Available downloads depend on the post and source.</sub>

## What can I do with it?

| Start with | Try this |
| --- | --- |
| A public post or file URL | Check the preview, pick an attachment if there are several, then download or share. **File Info** shows which source worked. |
| Video or audio | Play it, compress it, extract audio when available, or save subtitles as SRT, VTT or plain text. Missing captions? Transcribe on your device. |
| An image | Inspect it against a dark background, save the original or make a smaller copy. |
| A PDF | Jump to a page, save it as a PNG, extract a range, split the document into a ZIP or export existing text. |
| Markdown, CSV, JSON or Office files | Read a formatted preview, inspect the data or print the preview to PDF. Office previews show excerpts. |
| A ZIP or an unfamiliar file | Search an archive’s contents or keep the original if Kitty can’t render it. |

[Formats and limits](docs/guide.md#preview-formats) · [Large files](docs/guide.md#large-files) · [Platforms and sources](docs/sources.md) · [Troubleshooting](https://kittykit.app/help)

## Who gets the file?

**Local files** stay on your device. The first transcription downloads a speech model. Your audio stays on the device.

**Paste a link** and the lookup starts right away. Your browser can send the public URL or post ID to several matching services. A publisher or provider sends the file to your browser. A preview can transfer the entire file before you press **Download**. That button saves a copy.

A post can be public and still have no downloadable file. Site rules, browser permissions, codecs and available storage all matter. Keep private links and sign-in details out of KittyKit.

**Links eaten** counts successful browser opens and local assistant saves when counting is enabled. Failed lookups, conversions and saving another copy from the same preview add nothing. The official site enables analytics by default and respects supported browser privacy signals. You can switch analytics off in the menu.

[Privacy](https://kittykit.app/privacy) · [Terms](https://kittykit.app/terms) · [How the counters work](docs/analytics.md) · [How Kitty chooses a source](docs/providers.md)

## Use KittyKit with an assistant

Open [the setup guide](https://kittykit.app/mcp) for ChatGPT, Claude, Cursor, Codex and VS Code. Use that same address as your Streamable HTTP endpoint. For Codex, run

```sh
codex mcp add kittykit --url https://kittykit.app/mcp
```

| Ask your assistant | Tool | Result |
| --- | --- | --- |
| “I want to reuse the voiceover from my Reel. Open it in KittyKit with MP3 selected.” | `prepare_kittykit_link` | A link that prepares the requested format in your browser when available. |
| “Remove the timecodes from these captions so I can turn my tutorial into a blog post.” | `captions_to_text` | Plain text from the SRT or WebVTT cues you provide. |

The hosted tool receives the URL or subtitle text you send. The same two tools run locally over stdio. The assistant gets a link or text. Your browser handles the media when you open the link.

**“Save this Reel as an MP4.”** Paste the public link into your chat. With [local file tools](mcp/README.md#local-file-tools) installed, the assistant can bring back the actual file. The same source engine that powers the site checks for a usable copy on your computer. For a gallery, try “Save the second photo.” For your voiceover, ask for MP3.

From this checkout, run `npm run setup:local -- codex`. Substitute `claude`, `cursor`, `vscode`, `stdio` or `skill` for your client. The [agent skill](.agents/skills/kittykit/SKILL.md) and CLI also work without an MCP connection. Save only content you have permission to download. Public posts may go to multiple providers. Add `--no-analytics` at setup to disable aggregate counts.

After a release, run `npm run update:local` from a clean main checkout and restart your assistant to pick up the latest source changes.

[Local setup, examples and privacy](mcp/README.md) · [How the web app and Worker fit together](docs/architecture.md)

## Run it locally

Use Node.js 22.14 or later and npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local address Vite prints. Try a photo with **+** first. Development works without Firebase credentials, a Cloudflare account or an iPhone signing key.

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check both projects, build the PWA, then bundle the Worker for `/mcp`. |
| `npm start` | Serve the built web app at [localhost:8790](http://localhost:8790). Use the [MCP guide](mcp/README.md) to run the Worker. |
| `npm run test:mcp` | Check the hosted tools, local file safeguards and both MCP transports. |
| `npm run test:videos` | Run browser tests with fixture media after [installing Playwright](CONTRIBUTING.md). |
| `npm run standalone` | Make a single HTML file for desktop Chrome. Some features require the installed web app. |

## Find your way around

- [Architecture](docs/architecture.md) maps each part of the code to the job it does.
- [Contributing](CONTRIBUTING.md) covers checks, test data and changes to providers. [Security](SECURITY.md) explains how to report a problem privately.
- [Release checklist](docs/release.md) covers the signed shortcut, deploy checks, permissions and rollback.
- [Acknowledgements](ACKNOWLEDGEMENTS.md) credits the projects, providers, makers and artwork behind KittyKit. [Component notices](public/licenses/NOTICES.txt) cover third-party code.

## Building with KittyKit?

You can use the code in your own apps and websites, including commercial projects. Keep the [license](LICENSE) with your copies and show **[Powered by KittyKit](https://kittykit.app/)** in the footer, About page or Credits screen. For tools without an interface, put the credit in the README or help text.

Just using KittyKit? Your files need no watermark or credit. The license covers our code. The cat artwork, branding and demo media stay separate, and third-party components keep their own terms.

<p align="center">
  Built by <a href="https://github.com/amEya911">Ameya Kulkarni</a> and <a href="https://github.com/nirbhayph">Nirbhay Pherwani</a>. Managed by a cat. 🐾
  <br>
  <sub>Find us on LinkedIn · <a href="https://www.linkedin.com/in/ameya-kulkarni-/">Ameya</a> · <a href="https://www.linkedin.com/in/nirbhaypherwani/">Nirbhay</a></sub>
</p>
