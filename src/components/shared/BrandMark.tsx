'use client'
import { useState } from 'react'
import { BRAND_MARKS } from '@/lib/brand-marks'

/**
 * Third-party brand logo. Order: the official single-colour mark drawn as crisp SVG (src/lib/brand-marks.ts) on a tile in the brand's
 * own colour -> the full-colour logo from the logo CDN (for brands the mark set no longer carries) -> a monogram. The tile colour and
 * glyph colour are chosen for contrast, and near-black brands (GitHub, Vercel, Notion, X) use the theme's own ink so they invert with
 * the theme instead of vanishing on a dark page.
 */
const lum = (hex: string) => {
  const c = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

export function BrandMark({ slug, name, size = 32, radius = 8 }: { slug?: string; name: string; size?: number; radius?: number }) {
  const [cdnFailed, setCdnFailed] = useState(false)
  const mark = slug ? BRAND_MARKS[slug] : undefined
  const box: React.CSSProperties = { width: size, height: size, borderRadius: radius, display: 'grid', placeItems: 'center', flexShrink: 0, overflow: 'hidden' }

  if (mark) {
    const L = lum(mark.hex)
    const nearBlack = L < 0.04
    const bg = nearBlack ? 'var(--app-text)' : `#${mark.hex}`
    const fg = nearBlack ? 'var(--app-bg)' : L > 0.45 ? '#15130f' : '#ffffff'
    return (
      <div role="img" aria-label={name} style={{ ...box, background: bg, boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--app-text) 10%, transparent)' }}>
        <svg viewBox="0 0 24 24" width={size * 0.58} height={size * 0.58} fill={fg} aria-hidden="true"><path d={mark.d} /></svg>
      </div>
    )
  }
  if (slug && !cdnFailed) {
    return (
      <div style={{ ...box, background: '#ffffff', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--app-text) 12%, transparent)' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`https://logos.composio.dev/api/${slug}`} alt={name} width={size * 0.66} height={size * 0.66} loading="lazy" decoding="async" style={{ objectFit: 'contain' }} onError={() => setCdnFailed(true)} />
      </div>
    )
  }
  return (
    <div role="img" aria-label={name} style={{ ...box, background: 'var(--app-raised)', color: 'var(--app-text)', fontWeight: 700, fontSize: size * 0.42, border: '1px solid var(--app-line-2)' }}>
      {name.trim().charAt(0).toUpperCase()}
    </div>
  )
}

/** Just the official mark in the surrounding text colour (toolbar buttons, menu rows). Renders nothing for an unknown brand. */
export function BrandGlyph({ slug, size = 14, title }: { slug: string; size?: number; title?: string }) {
  const mark = BRAND_MARKS[slug]
  if (!mark) return null
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d={mark.d} />
    </svg>
  )
}
