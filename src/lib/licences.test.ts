import { describe, expect, it } from 'vitest'
import { checkLicences, isRestricted, licenceFinding, licenceText } from './licences'

describe('licences', () => {
  it('flags strong copyleft and non-commercial terms only', () => {
    for (const l of ['GPL-3.0', 'AGPL-3.0-only', 'SSPL-1.0', 'BUSL-1.1', 'CC-BY-NC-4.0', 'UNLICENSED', 'MIT AND GPL-2.0', '(MIT OR Apache-2.0) AND GPL-3.0', 'GPL-2.0 WITH Classpath-exception-2.0'])
      expect(isRestricted(l), l).toBe(true)
    for (const l of ['MIT', 'Apache-2.0', 'ISC', 'BSD-3-Clause', 'LGPL-3.0', 'MPL-2.0', '(MIT OR GPL-3.0)', 'Unlicense'])
      expect(isRestricted(l), l).toBe(false)
  })

  it('reads old and new manifest shapes, and reports a missing licence', () => {
    expect(licenceText({ license: { type: 'MIT' } })).toBe('MIT')
    expect(licenceText({ licenses: [{ type: 'MIT' }, { type: 'GPL-2.0' }] })).toBe('MIT OR GPL-2.0')
    expect(licenceFinding('a', '1.0.0', '')).toMatchObject({ reason: 'unknown' })
  })

  it('counts a failed lookup as not checked, not as a finding', async () => {
    const fetcher = (async (url: string) => url.includes('bad')
      ? { ok: false }
      : { ok: true, json: async () => ({ license: 'GPL-3.0' }) }) as unknown as typeof fetch
    const out = await checkLicences([{ name: '@x/y', version: '1.0.0' }, { name: 'bad', version: '1.0.0' }], fetcher)
    expect(out).toEqual({ checked: 1, notChecked: 1, findings: [{ package: '@x/y', version: '1.0.0', licence: 'GPL-3.0', reason: 'restricted' }] })
  })
})
