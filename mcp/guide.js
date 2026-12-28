const endpoint = document.querySelector('#endpoint')
const url = endpoint.value
const other = document.querySelector('#other')
const others = document.querySelector('#others')
const command = document.querySelector('#command')
const feedback = document.querySelector('#feedback')
const clients = document.querySelectorAll('[data-client]')
const guides = {
  ChatGPT: [
    'In Plugins, click + and pick “Add custom MCP server”.',
    'Name it KittyKit and paste the URL above.',
    'Choose no authentication, then connect.',
  ],
  Claude: [
    'Open Settings → Connectors → Add custom connector.',
    'Name it KittyKit, paste the URL above and add the connector.',
    'Enable KittyKit in a new chat.',
  ],
  Codex: [
    'Copy the command below and run it in your terminal.',
    'Start a new Codex session and check that KittyKit appears under /mcp.',
  ],
  Cursor: [
    'Open Cursor settings and choose Tools & MCP → New MCP Server.',
    'Add the entry below inside mcpServers in mcp.json. Save and enable KittyKit.',
  ],
  'Claude Code': [
    'Run the command below in your project’s terminal.',
    'Open Claude Code and use /mcp to check the connection.',
  ],
  'VS Code': [
    'Open the Command Palette and run “MCP: Add Server”.',
    'Choose HTTP, paste the URL above and name the server kittykit.',
    'Start the server and enable its tools in the Chat view.',
  ],
  'Other MCP clients': [
    'Add a remote MCP server with Streamable HTTP.',
    'Paste the URL above and connect without authentication.',
  ],
}
const commands = {
  Codex: 'codex mcp add kittykit --url ' + url,
  Cursor: '"kittykit": { "url": "' + url + '" }',
  'Claude Code': 'claude mcp add --transport http kittykit ' + url,
}
function closeOptions() {
  other.setAttribute('aria-expanded','false')
  others.hidden = true
}
function select(client) {
  const name = client.dataset.client
  const extra = others.contains(client)
  for (const item of clients) item.setAttribute('aria-pressed', String(item === client))
  other.classList.toggle('active', extra)
  const list = document.createElement('ol')
  list.append(...guides[name].map(line))
  if (extra) {
    const title = document.createElement('strong')
    title.textContent = name
    document.querySelector('#steps').replaceChildren(title,list)
    other.focus({ preventScroll:true })
  } else {
    document.querySelector('#steps').replaceChildren(list)
  }
  command.hidden = !commands[name]
  command.querySelector('code').textContent = commands[name] || ''
  command.setAttribute('aria-label', name==='Cursor' ? 'Copy configuration' : 'Copy command')
  document.querySelector('#examples span').textContent = name==='Other MCP clients'?'your chat':name
  closeOptions()
}
function line(text) {
  const li = document.createElement('li')
  li.textContent = text
  return li
}
for (const client of clients) client.onclick = () => select(client)
select(clients[0])
other.onclick = () => {
  if (!others.hidden) return closeOptions()
  others.hidden = false
  other.setAttribute('aria-expanded','true')
}
document.addEventListener('keydown', event => {
  if (event.key==='Escape' && !others.hidden) {
    closeOptions()
    other.focus()
  }
})
for (const event of ['pointerdown','focusin']) document.addEventListener(event, e => {
  if (!others.contains(e.target) && !other.contains(e.target)) closeOptions()
})
let timer
async function copy(button, content, message) {
  clearTimeout(timer)
  document.querySelector('.copied')?.classList.remove('copied')
  try {
    await navigator.clipboard.writeText(content)
    button.classList.add('copied')
    feedback.textContent = message
  } catch {
    if (button.id==='copy') endpoint.select()
    else {
      const range = document.createRange()
      range.selectNodeContents(button.firstElementChild)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
    }
    feedback.textContent = 'Text selected. Use Copy to finish.'
  }
  timer = setTimeout(() => {
    button.classList.remove('copied')
    feedback.textContent = ''
  }, 2000)
}
endpoint.onclick = () => endpoint.select()
const button = document.querySelector('#copy')
button.onclick = () => copy(button, url, 'Server URL copied')
command.onclick = () => copy(command, command.querySelector('code').textContent, 'Copied')
for (const item of document.querySelectorAll('.example')) {
  item.onclick = () => copy(item, item.querySelector('span').textContent, 'Prompt copied')
}
