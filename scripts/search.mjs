import {runnerImport} from 'vite'
import {writeFile,readFile} from 'node:fs/promises'

const config={configFile:false,mode:'videos'}
const {module:{pageBody}}=await runnerImport('./src/ui/page-content.ts',config)
const {module:{metadata,names,pages,address,origin}}=await runnerImport('./src/ui/search.ts',config)
export const publicPages=['home',...names]
export const routes=[...publicPages,'send']

const escaped=value=>value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function tags(shell,page){
  const {url,title,description,schema,robots}=metadata(page)
  return shell
    .replace('<title>KittyKit</title>',`<title>${escaped(title)}</title>
<link rel="canonical" href="${url}">
<meta name="robots" content="${robots}">
<meta name="application-name" content="KittyKit">
<meta name="apple-mobile-web-app-title" content="KittyKit">
<meta property="og:locale" content="en_US">
<meta name="twitter:title" content="${escaped(title)}">
<meta name="twitter:description" content="${escaped(description)}">
<meta name="twitter:image:alt" content="KittyKit’s striped cat with glowing lime eyes">
${schema?`<script type="application/ld+json">${schema}</script>`:''}`)
    .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*"/g,`$1${escaped(description)}"`)
    .replace(/(<meta property="og:title" content=")[^"]*"/,`$1${escaped(title)}"`)
    .replace(/(<meta property="og:url" content=")[^"]*"/,`$1${url}"`)
}

export async function writeSearchPages(root,shell){
  const style=await readFile('src/ui/pages.css','utf8')
  const links=names.map(page=>`<a href="./${page}">${pages[page]}</a>`).join(' · ')
  const home=metadata('home')
  const summary=`<noscript><div style="padding:24px;color:#241c30;text-align:center">
    ${home.description} Enable JavaScript to open a link or file.<br>${links}</div></noscript>`
  shell=shell.replace(/href="#(about|terms|privacy)"/g,'href="./$1" data-page="$1"')
  for(const page of routes){
    let html=tags(shell,page)
    if(names.includes(page)){
      // Serve real text to readers without JS. The app replaces this first
      // paint with the same content plus the menu and interactive controls.
      const article=pageBody(page).replace('class="storyCat panelKitty" aria-hidden="true">',
        'class="storyCat panelKitty" aria-hidden="true"><img class="fur" alt="" src="art/peek.webp">')
      const initial=`<main id="staticPage" class="study plain storyPage">
        <div class="storyWrap"><div class="storyHead"><a class="brand" href="./" aria-label="KittyKit home"><img alt="" src="art/mark.svg"><img src="art/wordmark.svg" alt="KittyKit"></a></div>
        <article>${article}</article><div style="padding:18px;text-align:center">${links}</div></div>
      </main>`
      html=html.replace('<body>',`<body data-page="${page}">`)
        .replace('<section class="study plain"', '<section hidden class="study plain"')
        .replace('</head>',()=>`<style id="initialStyles">${style}</style></head>`)
        .replace('</body>',()=>initial+'</body>')
    }else if(page==='home'){
      html=html.replace('<div class="tool">',()=>'<div class="tool">'+summary)
    }
    await writeFile(root+(page==='home'?'index':page)+'.html',html)
  }

  const locations=publicPages.map(p=>`  <url><loc>${address(p)}</loc></url>`).join('\n')
  await writeFile(root+'sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${locations}
</urlset>\n`)
  await writeFile(root+'robots.txt',`User-agent: *
Allow: /

Sitemap: ${origin}/sitemap.xml\n`)
  const docs=publicPages.map(page=>{
    const {url,title,description}=metadata(page)
    return `- [${title}](${url}): ${description}`
  })
  await writeFile(root+'llms.txt',`# KittyKit

> A browser app for previewing, converting and saving files you have permission to download.

Local file conversions run on the device. Public links can go to third-party services. Available formats depend on the source, the file and the browser.

## Assistants

- [KittyKit MCP and setup](https://kittykit.app/mcp) supports remote previews and subtitle cleanup.
- [KittyKit agent skill](https://kittykit.app/SKILL.md) describes local downloads from supported public posts. The installed folder tools can save and convert files on the user's device.

## Public pages

${docs.join('\n')}\n`)
}
