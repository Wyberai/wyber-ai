import { describe, expect, it } from 'vitest'
import { initialsOf, others } from './presence'

describe('who else is here', () => {
  it('sends initials, never the address', () => {
    expect(initialsOf('asha.rao@example.com')).toBe('AR')
    expect(initialsOf('')).toBe('?')
  })
  it('leaves out this tab and cuts whatever was sent', () => {
    expect(others({ me: [{ initials: 'ME' }], a: [{ initials: 'LONGNAME' }], b: [] }, 'me')).toEqual([{ id: 'a', initials: 'LO' }, { id: 'b', initials: '?' }])
  })
})
