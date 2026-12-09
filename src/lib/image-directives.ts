// Image directives — how generated apps get real imagery without ever shipping
// a broken or placeholder box.
//
// The builder writes a token where it wants an image:
//   <img src="{{wyber-image: serene mountain lake at dawn | 16:9}}" alt="…" />
//
// • Stored source keeps the token.
// • PREVIEW: before each preview build the editor asks /api/images/resolve-directives for REAL persisted images. Each unique image
//   is made once and cached, so rebuilds and publish reuse it. Any token that comes back without a real address (the image service
//   is not configured, is busy, or failed) is resolved by resolveDirectivesForPreview to a tasteful, deterministic gradient SVG
//   data URI — always a valid <img src>, never broken — and the preview says so (src/lib/picture-status.ts).
// • PUBLISH resolves tokens to real, PERSISTED images the same way when image generation is
//   configured, else the same gradient fallback (so the live app is never broken).
//
// All functions here are pure and dependency-free so they unit-test cleanly.

export interface ImageDirective {
  token: string // the exact "{{wyber-image: … }}" text to replace
  prompt: string
  ratio: string // normalized "WxH"
}

// {{wyber-image: <prompt> [| <ratio>] }}  — ratio optional.
const DIRECTIVE_RE =
  /\{\{\s*wyber-image\s*:\s*([^|}]+?)\s*(?:\|\s*([^}]+?)\s*)?\}\}/gi

/** Normalize a ratio hint to "WxH" pixels (used for SVG size + DALL·E size). */
export function ratioToSize(ratio?: string): string {
  const r = (ratio || '').trim().toLowerCase()
  if (r === '1:1' || r === 'square' || r === '1024x1024') return '1024x1024'
  if (r === '9:16' || r === 'tall' || r === 'portrait' || r === '1024x1792') return '1024x1792'
  if (r === '16:9' || r === 'wide' || r === 'landscape' || r === 'banner' || r === '1792x1024') return '1792x1024'
  return '1792x1024' // default: a wide hero
}

function sizePx(ratio: string): { w: number; h: number } {
  const [w, h] = ratioToSize(ratio).split('x').map(Number)
  return { w: w || 1792, h: h || 1024 }
}

/** Find every distinct image directive across a file map. */
export function extractImageDirectives(files: Record<string, { content?: string } | string>): ImageDirective[] {
  const seen = new Map<string, ImageDirective>()
  for (const val of Object.values(files || {})) {
    const content = typeof val === 'string' ? val : (val?.content ?? '')
    if (!content) continue
    for (const m of content.matchAll(DIRECTIVE_RE)) {
      const token = m[0]
      if (!seen.has(token)) {
        seen.set(token, { token, prompt: (m[1] || '').trim(), ratio: ratioToSize(m[2]) })
      }
    }
  }
  return [...seen.values()]
}

/** Replace one specific token string everywhere it appears in the file map. */
export function replaceTokenInFiles<T extends Record<string, { content?: string } | string>>(
  files: T,
  token: string,
  replacement: string,
): T {
  const out: Record<string, { content?: string } | string> = {}
  for (const [path, val] of Object.entries(files)) {
    if (typeof val === 'string') {
      out[path] = val.split(token).join(replacement)
    } else {
      const content = val?.content ?? ''
      out[path] = content.includes(token) ? { ...val, content: content.split(token).join(replacement) } : val
    }
  }
  return out as T
}

// Deterministic, dependency-free hash → hue, so the same prompt always yields the
// same gradient (stable across preview/publish and re-renders).
function hashHue(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  const hue = Math.abs(h) % 360
  // The violet band (about 250 to 310) is the generic "AI app" colour, and it looked wrong behind a coffee roaster's hero. Any hue
  // that lands there is moved a fixed step to a warm or green one, so the same prompt still gives the same colour every time.
  return hue >= 250 && hue <= 310 ? (hue + 110) % 360 : hue
}

/** A tasteful gradient SVG as a data URI — always a valid <img src>. */
export function gradientDataUri(prompt: string, ratio: string): string {
  const { w, h } = sizePx(ratio)
  const hue = hashHue(prompt)
  const hue2 = (hue + 40) % 360
  const c1 = `hsl(${hue} 70% 56%)`
  const c2 = `hsl(${hue2} 72% 44%)`
  const c3 = `hsl(${(hue + 200) % 360} 65% 60%)`
  // A visible "this is a placeholder" label so a generated app never looks
  // broken/cheap while its real image is still resolving (or if the user hasn't
  // swapped their own in). Scaled to the image; hidden on very small tiles where
  // text would be illegible.
  // The label sits in the bottom-right corner, small. Centred, it landed behind the headline whenever the picture was used as a
  // full-width hero, and the two overlapped.
  const fs = Math.max(11, Math.round(Math.min(w, h) * 0.035))
  const showLabel = Math.min(w, h) >= 90
  const pad = Math.round(fs * 1.2)
  const label = showLabel
    ? `<g font-family="system-ui,-apple-system,Segoe UI,sans-serif" text-anchor="end" fill="#ffffff">` +
      `<text x="${w - pad}" y="${h - pad - fs * 1.3}" font-size="${fs}" font-weight="700" opacity="0.85">Placeholder image</text>` +
      `<text x="${w - pad}" y="${h - pad}" font-size="${Math.round(fs * 0.85)}" opacity="0.7">Tap to upload your own</text>` +
      `</g>`
    : ''
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>` +
    `<radialGradient id="r" cx="0.8" cy="0.15" r="0.6">` +
    `<stop offset="0" stop-color="${c3}" stop-opacity="0.55"/><stop offset="1" stop-color="${c3}" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="${w}" height="${h}" fill="url(#g)"/>` +
    `<rect width="${w}" height="${h}" fill="url(#r)"/>` +
    label +
    `</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

// A wrapper component that builds the token at runtime, e.g. src={`{{wyber-image: ${prompt} | ${ratio}}}`}, can never be
// resolved (the text is not in the source). Found on the 15 Nov wedding site: every image was broken. Such a template
// literal becomes the neutral placeholder so no image is ever a broken box; a real image needs a literal token at the call site.
const DYNAMIC_DIRECTIVE_RE = /`\s*\{\{\s*wyber-image\s*:[^`]*\$\{[^`]*`/gi

export function neutralizeDynamicDirectives(content: string): string {
  if (!content || !content.includes('wyber-image')) return content
  return content.replace(DYNAMIC_DIRECTIVE_RE, () => JSON.stringify(gradientDataUri('image', '4:5')))
}

/** Resolve every token to its gradient fallback — used for preview and as the
 *  publish-time fallback when real image generation is unavailable. */
export function resolveDirectivesForPreview(content: string): string {
  if (!content || !content.includes('{{')) return content
  return neutralizeDynamicDirectives(content).replace(DIRECTIVE_RE, (_full, prompt: string, ratio?: string) =>
    gradientDataUri((prompt || '').trim(), ratioToSize(ratio)),
  )
}

/** Map a whole file's content (string) through preview resolution. */
export function resolveFilesForPreview(files: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [path, content] of Object.entries(files)) {
    out[path] = resolveDirectivesForPreview(content)
  }
  return out
}

export function hasImageDirectives(files: Record<string, { content?: string } | string>): boolean {
  return extractImageDirectives(files).length > 0
}
