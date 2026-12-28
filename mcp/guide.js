const endpoint = document.querySelector('#endpoint')
const copy = document.querySelector('#copy')
let reset
copy.addEventListener('click', async () => {
  clearTimeout(reset)
  try {
    await navigator.clipboard.writeText(endpoint.value)
    copy.textContent = 'Copied!'
  } catch {
    endpoint.select()
    copy.textContent = 'Selected'
  }
  reset = setTimeout(() => { copy.textContent = 'Copy' }, 2200)
})
endpoint.addEventListener('click', () => endpoint.select())

const url = endpoint.value
const instructions = {
  ChatGPT: ['In ChatGPT on the web, open Plugins and add a custom MCP server. Paste the URL and choose no authentication. Some workspaces use Settings → Apps → Create. Availability depends on your plan and admin.'],
  Claude: ['Open Settings → Connectors. Add a custom connector, name it KittyKit and paste the URL. A team admin may need to add it first.'],
  Codex: ['Run this in your terminal, then start a new Codex session.', 'codex mcp add kittykit --url ' + url],
  'Claude Code': ['Run this command, then check /mcp in Claude Code.', 'claude mcp add --transport http kittykit ' + url],
  Cursor: ['Open MCP settings and add the server to the mcpServers section of mcp.json.', JSON.stringify({ kittykit: {url} }, null, 2)],
  'VS Code': ['Run “MCP: Add Server” from the Command Palette. Choose HTTP, paste the URL and name the server kittykit.'],
  'Other MCP clients': ['Choose Streamable HTTP, paste the URL and connect without authentication. Your client must support remote MCP servers.'],
}
const client = document.querySelector('#client')
const steps = document.querySelector('#steps')
function showInstructions() {
  const [body, snippet] = instructions[client.value]
  steps.textContent = body
  if (snippet) {
    const code = document.createElement('code')
    code.textContent = snippet
    steps.append(code)
  }
}
client.addEventListener('change', showInstructions)
showInstructions()
