// Reads the licence each package declares and names the ones whose terms may limit selling or closing an app.

export interface LicenceFinding { package: string; version: string; licence: string; reason: 'restricted' | 'unknown' }

const RESTRICTED = /^(AGPL|GPL|SSPL|BUSL|OSL|EUPL|CPAL|RPL)\b|^CC-BY(-SA)?-NC|^CC-BY-NC|Commons[- ]Clause|PolyForm-Noncommercial|^UNLICENSED$/i

/** Null means the lookup failed, which says nothing about the licence. An empty string means none was declared. */
export function licenceText(manifest: unknown): string {
  const m = manifest as { license?: unknown; licenses?: unknown } | null
  const one = (v: unknown) => typeof v === 'string' ? v : (v as { type?: string } | null)?.type ?? ''
  if (m?.license) return one(m.license)
  return Array.isArray(m?.licenses) ? m.licenses.map(one).filter(Boolean).join(' OR ') : ''
}

/** SPDX expressions: with OR one permissive choice is enough, with AND every part applies. */
export function isRestricted(expression: string): boolean {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? []
  let i = 0
  const either = (): boolean => {
    let result = both()
    while (/^or$/i.test(tokens[i] ?? '')) { i++; const next = both(); result = result && next }
    return result
  }
  const both = (): boolean => {
    let result = single()
    while (/^and$/i.test(tokens[i] ?? '')) { i++; const next = single(); result = result || next }
    return result
  }
  const single = (): boolean => {
    if (tokens[i] === '(') { i++; const inner = either(); i++; return inner }
    let id = tokens[i++] ?? ''
    if (/^with$/i.test(tokens[i] ?? '')) i += 2
    if (/^commons$/i.test(id) && /^clause$/i.test(tokens[i] ?? '')) { id = 'Commons-Clause'; i++ }
    return RESTRICTED.test(id)
  }
  return either()
}

export function licenceFinding(name: string, version: string, licence: string): LicenceFinding | null {
  if (!licence || /^SEE LICEN[CS]E/i.test(licence)) return { package: name, version, licence: licence || 'none declared', reason: 'unknown' }
  return isRestricted(licence) ? { package: name, version, licence, reason: 'restricted' } : null
}

export async function checkLicences(packages: { name: string; version: string }[], fetcher: typeof fetch = fetch) {
  const results = await Promise.all(packages.map(async ({ name, version }) => {
    try {
      const res = await fetcher(`https://registry.npmjs.org/${name.replace('/', '%2F')}/${encodeURIComponent(version)}`, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) return { checked: false as const }
      return { checked: true as const, finding: licenceFinding(name, version, licenceText(await res.json())) }
    } catch {
      return { checked: false as const }
    }
  }))
  return {
    checked: results.filter(r => r.checked).length,
    notChecked: results.filter(r => !r.checked).length,
    findings: results.flatMap(r => r.checked && r.finding ? [r.finding] : []),
  }
}
