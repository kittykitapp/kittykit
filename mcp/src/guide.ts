// Browser visits get the setup guide. The protocol uses the same URL over POST.
const copy = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="3"/><path d="M5 15a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h7a2 2 0 0 1 2 2"/></svg>'
const paw = '<svg viewBox="0 0 32 32"><ellipse cx="5" cy="13" rx="3.2" ry="4.5" transform="rotate(-23 5 13)"/><ellipse cx="12" cy="7" rx="3.4" ry="4.9"/><ellipse cx="21" cy="7" rx="3.4" ry="4.9"/><ellipse cx="27" cy="14" rx="3.2" ry="4.5" transform="rotate(23 27 14)"/><path d="M7 22c3-4 5-8 9-8s6 4 9 8c4 6-1 9-6 7q-3-1-6 0c-5 2-10-1-6-7"/></svg>'
const tab = (name:string, icon:string) => `<button data-client="${name}" aria-pressed="${name==='ChatGPT'}"><img src="/mcp-icons/${icon}.svg" alt="">${name}</button>`
const example = (prompt:string) => `<button class="example" aria-label="Copy prompt. ${prompt}"><span>${prompt}</span>${copy}</button>`
export const guide = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#c5cef6">
  <title>KittyKit MCP · Connect your assistant</title>
  <meta name="description" content="Open previews from chat or let your desktop assistant save a clip, photo or audio file in a folder you choose.">
  <link rel="icon" href="/art/favicon-48.png">
  <link rel="stylesheet" href="/mcp-setup.css">
  <script src="/mcp-setup.js" defer></script>
</head>
<body>
<header>
  <a class="brand" href="/" aria-label="KittyKit home"><img src="/art/mark.svg" alt="" width="36"><img src="/art/wordmark.svg" alt="KittyKit" width="107"></a>
  <a class="open" href="/">Open KittyKit</a>
</header>
<main>
  <div class="intro">
    <div><h1>KittyKit MCP</h1><p>Bring Kitty into your chat.</p></div>
    <img class="kitty" src="/art/peek.webp" alt="" width="320" height="160">
  </div>
  <div class="bar">
    <img src="/mcp-icons/mcp.svg" alt="">
    <input aria-label="MCP server URL" id="endpoint" value="https://kittykit.app/mcp" readonly>
    <button id="copy" aria-label="Copy MCP server URL">${copy}<span>Copy<span class="wide"> URL</span></span></button>
  </div>
  <section aria-labelledby="connect">
    <h2 id="connect">Choose your assistant</h2>
    <div class="clients" role="group" aria-labelledby="connect">
      ${tab('ChatGPT','openai')}${tab('Claude','claude-color')}${tab('Codex','codex-color')}${tab('Cursor','cursor')}
      <button id="other" aria-expanded="false" aria-controls="others"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="4" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="20" cy="12" r="2"/></svg>More</button>
      <div id="others" hidden>
        ${tab('Claude Code','claudecode-color')}
        <button data-client="VS Code" aria-pressed="false">VS Code</button>
        <button data-client="Other MCP clients" aria-pressed="false">Other MCP clients</button>
      </div>
    </div>
    <div id="modes" role="group" aria-label="Choose where KittyKit runs" hidden>
      <button id="onDevice" aria-pressed="false">Save files locally</button>
      <button id="inChat" aria-pressed="true">Get a link</button>
    </div>
    <div id="steps" aria-live="polite">
      <ol><li>Add a Streamable HTTP server in your assistant.</li><li>Name it KittyKit, paste the URL above and connect without authentication.</li></ol>
    </div>
    <button id="command" hidden><code></code>${copy}</button>
    <p class="note" id="localInfo" hidden>Public links can go to matching sources. Files go to <strong>~/KittyKit-files</strong>. <a href="https://github.com/kittykitapp/kittykit/tree/main/mcp">Local setup</a></p>
    <p class="note" id="chatInfo">Chat opens a preview. For a file saved straight to disk, choose a desktop assistant above.</p>
  </section>
  <section class="prompts" aria-labelledby="examples">
    <h2 id="examples">Try it in <span>ChatGPT</span></h2>
    ${example('Open my Reel in KittyKit so I can send the video in our group chat.')}
    ${example('Open this clip as an MP3 in KittyKit. I want to reuse my voiceover.')}
    ${example('Turn these subtitles into a transcript I can use in a blog post.')}
    <p class="note"><span id="hint">Add your public link or captions to the prompt.</span> <a href="/SKILL.md">Agent skill</a> · <a href="/privacy">Privacy</a></p>
  </section>
  <div id="feedback" role="status"></div>
</main>
<footer><div>Built by <a href="/about#makers">two humans<svg aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none"><path d="M1 6Q36 -2 97 3Q102 4 98 6Q42 4 4 10Q-1 10 1 6"/></svg></a>. Managed by a cat.<span aria-hidden="true">${paw.repeat(3)}</span></div></footer>
</body></html>`
