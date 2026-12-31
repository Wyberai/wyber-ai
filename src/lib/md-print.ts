// The project document as a page to print (the browser saves it as a PDF) and as slides: one self-contained HTML file.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inline = (s: string) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')

export const LINES_PER_SLIDE = 7

interface Line { kind: 'h1' | 'h2' | 'h3' | 'li' | 'p' | 'code'; text: string }

function lines(markdown: string): Line[] {
  let code = false
  const out: Line[] = []
  for (const line of markdown.replace(/\r/g, '').split('\n')) {
    if (/^\s*```/.test(line)) { code = !code; continue }
    if (code) { out.push({ kind: 'code', text: line }); continue }
    const heading = /^(#{1,3})\s+(.*)/.exec(line)
    const bullet = /^\s*[-*]\s+(.*)/.exec(line)
    if (heading) out.push({ kind: `h${heading[1].length}` as Line['kind'], text: heading[2] })
    else if (bullet) out.push({ kind: 'li', text: bullet[1] })
    else if (line.trim()) out.push({ kind: 'p', text: line })
  }
  return out
}

const html = (list: Line[]) => {
  let out = '', open = ''
  const close = () => { if (open) { out += `</${open}>`; open = '' } }
  for (const l of list) {
    const want = l.kind === 'li' ? 'ul' : l.kind === 'code' ? 'pre' : ''
    if (want !== open) { close(); if (want) { out += `<${want}>`; open = want } }
    if (l.kind === 'code') out += `${esc(l.text)}\n`
    else if (l.kind === 'li') out += `<li>${inline(l.text)}</li>`
    else out += `<${l.kind}>${inline(l.text)}</${l.kind}>`
  }
  close()
  return out
}

const page = (title: string, css: string, body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;font-family:system-ui,sans-serif;color:#18181b;background:#fff;line-height:1.5}code,pre{font-family:ui-monospace,monospace;font-size:.85em}pre{white-space:pre-wrap;background:#f4f4f5;padding:10px}${css}</style></head><body>${body}</body></html>`

export const toPrintPage = (markdown: string, title: string) =>
  page(title, 'body{max-width:720px;margin:0 auto;padding:24px}h1,h2,h3{break-after:avoid}@page{margin:18mm}', html(lines(markdown)))

/** A slide for each heading; a long section runs on to more slides. Code is left out. */
export function slidesOf(markdown: string): { title: string; body: Line[] }[] {
  const slides: { title: string; body: Line[] }[] = []
  let current: { title: string; body: Line[] } | null = null
  for (const l of lines(markdown)) {
    if (l.kind === 'code') continue
    if (l.kind.startsWith('h')) { current = { title: l.text, body: [] }; slides.push(current); continue }
    if (!current) { current = { title: '', body: [] }; slides.push(current) }
    if (current.body.length >= LINES_PER_SLIDE) { current = { title: current.title, body: [] }; slides.push(current) }
    current.body.push(l)
  }
  // A heading with only sub-headings under it has nothing to show, except the opening title.
  // A list of file names is nothing to present.
  return slides.filter((s, i) => (s.body.length || i === 0) && s.title !== 'All files')
}

export function toSlides(markdown: string, title: string): string {
  const slides = slidesOf(markdown).map(s => `<section><h2>${inline(s.title)}</h2>${html(s.body)}</section>`).join('')
  return page(title,
    'section{box-sizing:border-box;min-height:100vh;padding:8vh 10vw;display:flex;flex-direction:column;justify-content:center;font-size:clamp(16px,2.4vw,28px);scroll-snap-align:start}html{scroll-snap-type:y mandatory}@page{size:landscape;margin:0}@media print{section{break-after:page}}',
    `${slides}<script>addEventListener('keydown',function(e){var k=e.key,d=k==='ArrowRight'||k==='PageDown'||k===' '?1:k==='ArrowLeft'||k==='PageUp'?-1:0;if(!d)return;e.preventDefault();scrollBy({top:d*innerHeight,behavior:'smooth'})})</script>`)
}
