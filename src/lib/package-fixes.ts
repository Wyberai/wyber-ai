// The smallest upgrade that clears a package's known advisories without crossing a major version, and the package.json edit for it.
import semver from 'semver'

export interface Advisory { affected?: { package?: { name?: string }; ranges?: { type?: string; events?: { introduced?: string; fixed?: string }[] }[] }[] }
export interface PackageFix { package: string; from: string; to: string; cleared: number; left: number }

/** The first fixed version above `version` for one advisory, or null when it names none. */
function fixedIn(name: string, version: string, advisory: Advisory): string | null {
  for (const a of advisory.affected ?? []) {
    if (a.package?.name !== name) continue
    for (const range of a.ranges ?? []) {
      if (range.type !== 'SEMVER' && range.type !== 'ECOSYSTEM') continue
      let from: string | null = null
      for (const e of range.events ?? []) {
        if (e.introduced !== undefined) from = e.introduced === '0' ? '0.0.0' : e.introduced
        else if (e.fixed && from !== null) {
          if (semver.valid(from) && semver.valid(e.fixed) && semver.gte(version, from) && semver.lt(version, e.fixed)) return e.fixed
          from = null
        }
      }
    }
  }
  return null
}

export function packageFix(name: string, version: string, advisories: Advisory[]): PackageFix | null {
  if (!semver.valid(version)) return null
  let to = version
  let cleared = 0
  for (const advisory of advisories) {
    const fixed = fixedIn(name, version, advisory)
    if (!fixed || semver.major(fixed) !== semver.major(version)) continue
    cleared++
    if (semver.gt(fixed, to)) to = fixed
  }
  return cleared ? { package: name, from: version, to, cleared, left: advisories.length - cleared } : null
}

/** package.json with the fixed versions written in, keeping each entry's ^ or ~. Null when nothing changed. */
export function applyPackageFixes(content: string, fixes: PackageFix[]): string | null {
  let pkg: Record<string, Record<string, string> | undefined>
  try { pkg = JSON.parse(content) } catch { return null }
  let changed = false
  for (const fix of fixes) {
    for (const group of ['dependencies', 'devDependencies']) {
      const range = pkg[group]?.[fix.package]
      if (typeof range !== 'string') continue
      const next = (range.startsWith('~') ? '~' : range.startsWith('^') ? '^' : '') + fix.to
      if (next !== range) { pkg[group]![fix.package] = next; changed = true }
    }
  }
  return changed ? JSON.stringify(pkg, null, 2) + '\n' : null
}
