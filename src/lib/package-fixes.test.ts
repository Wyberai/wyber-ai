import { describe, expect, it } from 'vitest'
import { applyPackageFixes, packageFix } from './package-fixes'

const advisory = (introduced: string, fixed?: string) => ({ affected: [{ package: { name: 'left' }, ranges: [{ type: 'SEMVER', events: [{ introduced }, ...(fixed ? [{ fixed }] : [])] }] }] })

describe('packageFix', () => {
  it('picks the version that clears every advisory fixable in the same major', () => {
    expect(packageFix('left', '1.2.0', [advisory('0', '1.2.3'), advisory('1.0.0', '1.4.0')])).toEqual({ package: 'left', from: '1.2.0', to: '1.4.0', cleared: 2, left: 0 })
  })
  it('leaves what needs a new major or has no fix', () => {
    expect(packageFix('left', '1.2.0', [advisory('0', '1.2.3'), advisory('0', '2.0.0'), advisory('0')])).toEqual({ package: 'left', from: '1.2.0', to: '1.2.3', cleared: 1, left: 2 })
    expect(packageFix('left', '1.2.0', [advisory('0', '2.0.0')])).toBeNull()
  })
  it('ignores ranges that do not hold the installed version', () => {
    expect(packageFix('left', '3.1.0', [advisory('1.0.0', '1.5.0')])).toBeNull()
  })
})

describe('applyPackageFixes', () => {
  const fix = [{ package: 'left', from: '1.2.0', to: '1.4.0', cleared: 1, left: 0 }]
  it('writes the new version and keeps the prefix', () => {
    const out = applyPackageFixes(JSON.stringify({ dependencies: { left: '^1.2.0' }, devDependencies: { right: '1.0.0' } }), fix)!
    expect(JSON.parse(out)).toEqual({ dependencies: { left: '^1.4.0' }, devDependencies: { right: '1.0.0' } })
  })
  it('returns null for unreadable or unchanged files', () => {
    expect(applyPackageFixes('nope', fix)).toBeNull()
    expect(applyPackageFixes(JSON.stringify({ dependencies: { other: '1.0.0' } }), fix)).toBeNull()
  })
})
