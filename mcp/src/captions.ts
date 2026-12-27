const timing = /^(?:\d+:)?\d{2}:\d{2}[,.]\d{3}\s+-->\s+(?:\d+:)?\d{2}:\d{2}[,.]\d{3}(?:\s|$)/
const metadata = /^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/

// A cue may begin with an identifier. Only strip caption markup, so literal
// comparisons like “3 < 4” and repeated lines of dialogue survive the export.
export function captionText(input: string): string {
  const cues: string[] = []
  const blocks = input.trim().replace(/\r\n?/g, '\n').split(/\n(?:[ \t]*\n)+/)
  for (const block of blocks) {
    const lines = block.trim().split('\n')
    const first = lines[0] ?? ''
    if (metadata.test(first)) continue
    const time = timing.test(first) ? 0 : 1
    if (!timing.test(lines[time]?.trim() ?? '')) continue

    const text = lines.slice(time + 1).join(' ')
      .replace(/<\/?(?:b|i|u|ruby|rt|font|v|lang|c)\b[^<>]*>|<\d[\d:.]*>/gi, '')
      .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&nbsp;', ' ')
      .replaceAll('&amp;', '&').trim()
    if (text) cues.push(text)
  }
  return cues.join('\n')
}
