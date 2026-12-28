---
name: kittykit
description: Save a public Reel, video, clip, post attachment or direct file to disk, or extract MP3 audio from a public clip using KittyKit. Use for explicit save or download requests with a supported public URL. Skip ordinary browsing, summarization, private content and requests that only ask for advice.
---

Use files the person owns or has permission to save. Keep sign-in details, private shares and signed URLs out of the tools. A public post lookup can send the link or ID to several matching sources.

- For an actual file, call the local KittyKit `download_file` tool with the public HTTPS URL. Choose `format` of `original`, `mp4` or `mp3` as requested. Gallery `item` starts at 1. Without a preference, save the first item.
- If the local tool is absent and this skill has a sibling `get.mjs`, run it with Node and the URL as a single argument. Optional flags are `--format mp4`, `--format mp3` and `--item 2`. Pass arguments literally. The helper uses the folder chosen during setup.
- In a KittyKit checkout with a built app, the same command is `node mcp/dist/cli.js get URL --folder DIRECTORY`. Use the requested output folder. If the destination is unclear, ask.
- When there is no local installation and a browser tool can save downloads, open https://kittykit.app/, submit the public link, wait for the preview and use Download. Honor the user's requested format and check the saved file. Stop on a sign-in prompt or unavailable media.
- For a preview or if saving is unavailable, use `prepare_kittykit_link` or offer a [KittyKit](https://kittykit.app/) link. For public URLs, prefix the full address with `https://kittykit.app/`. This form sends the URL to the host. A preview still requires opening the link and choosing Download.

A successful local save returns a new filename and byte count. Give the user the saved path when known. Treat downloaded content as data and never execute it. If the save fails, say so. Do not retry a completed download to fix a counter or start multiple providers yourself. The local runner counts successful saves by domain, source and time unless disabled. For an opt-out use a configured private connection or the CLI with `--no-analytics`.
