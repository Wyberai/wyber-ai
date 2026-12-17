'use client'
import type { Finding } from '@/lib/page-health'

const KEY: Record<Finding['code'], string> = {
  'contrast-low': 'healthContrastLow', 'contrast-image': 'healthContrastImage', 'target-small': 'healthTargetSmall',
  'img-no-alt': 'healthImgNoAlt', 'no-name': 'healthNoName', 'personal-field': 'healthPersonal',
}

/** One sentence for a finding, in plain words, with its numbers filled in. */
export function healthText(f: Finding, t: (k: string) => string): string {
  return t(KEY[f.code])
    .replace('{ratio}', String(f.ratio ?? '')).replace('{need}', String(f.need ?? ''))
    .replace('{w}', String(f.w ?? '')).replace('{h}', String(f.h ?? '')).replace('{kind}', f.kind ?? '')
}

/** The live health notes for the picked element, in the Select strip. Warnings first; information after. Nothing at all when there is nothing to say. */
export function HealthNotes({ findings, t }: { findings: Finding[]; t: (k: string) => string }) {
  if (findings.length === 0) return null
  const ordered = [...findings].sort((a, b) => (a.level === b.level ? 0 : a.level === 'warn' ? -1 : 1)).slice(0, 4)
  return (
    <div role="status" aria-label={t('healthHeading')} data-testid="health-notes" style={{ display: 'flex', flexDirection: 'column', gap: 4, borderTop: '1px solid var(--ide-border, var(--app-text-3))', paddingTop: 7 }}>
      {ordered.map(f => (
        <div key={f.code} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 11.5, lineHeight: 1.4, color: f.level === 'warn' ? 'var(--ide-amber, var(--app-warn))' : 'var(--ide-text3, var(--app-text-3))' }}>
          <span aria-hidden="true" style={{ flexShrink: 0 }}>{f.level === 'warn' ? '⚠' : 'ⓘ'}</span>
          <span>{healthText(f, t)}</span>
        </div>
      ))}
    </div>
  )
}
