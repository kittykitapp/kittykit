// Only direct browser visits receive this document. Protocol GETs still receive
// 405 because this stateless server doesn't maintain an SSE stream.
export const guide = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#c5cef6">
  <title>Connect KittyKit to your AI assistant</title>
  <link rel="icon" href="/art/favicon-48.png">
  <link rel="stylesheet" href="/mcp-setup.css">
  <script src="/mcp-setup.js" defer></script>
</head>
<body>
<header>
  <a class="brand" href="/" aria-label="KittyKit home"><img src="/art/mark.svg" alt="" width="34"><img src="/art/wordmark.svg" alt="KittyKit" width="102"></a>
  <a class="open" href="/">Open KittyKit</a>
</header>
<main>
  <h1>KittyKit for AI</h1>
  <p class="intro">Turn a link into a preview or subtitles into plain text.</p>
  <img class="kitty" src="/art/peek.webp" alt="" width="320" height="160">
  <section>
    <label for="endpoint">MCP server URL</label>
    <div class="copy"><input id="endpoint" readonly value="https://kittykit.app/mcp" spellcheck="false"><button id="copy" aria-live="polite">Copy</button></div>
    <label for="client">Connect with</label>
    <select id="client">
      <option>ChatGPT</option><option>Claude</option><option>Codex</option><option>Claude Code</option>
      <option>Cursor</option><option>VS Code</option><option>Other MCP clients</option>
    </select>
    <div id="steps" aria-live="polite">Add a Streamable HTTP server in your client, paste the URL and connect without authentication.</div>
    <div class="example"><strong>Try asking</strong><p>“Make a KittyKit link for this clip and select MP3.”</p></div>
  </section>
  <p class="note">Only share public links or captions you’re comfortable sending. Your browser handles the file when you open a preview. <a href="/privacy">Privacy</a></p>
</main>
<footer>Built by <a href="/about#makers">two humans</a>. Managed by a cat. <img src="/art/pad.svg" alt="" width="18"></footer>
</body></html>`
