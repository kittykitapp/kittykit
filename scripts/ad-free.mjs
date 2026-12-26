// Set the policy before any app script or preload in both distributions.
export function adFreeHTML(html,videoOnly=false,hosted=false) {
  if(videoOnly)html=html
    .replace(/<button type="button" id="file"[^>]*>\+<\/button>/,'')
    .replace('<input type="file" id="picker" hidden>','')
    .replace('Paste any URL','Paste a video link')
    .replace('aria-label="Link"', 'aria-label="Video link"')
  const policy = "frame-src "+(hosted?"'self'":"'none'")+"; object-src 'none'; form-action 'none'; base-uri 'none'; img-src 'self' blob: data:; media-src 'self' blob: data:"
  return html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">')
    .replace('Private on This Device','How links are handled')
    .replace('Paste any URL','Paste a post or file link')
}
