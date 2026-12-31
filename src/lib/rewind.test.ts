import { describe, expect, it } from 'vitest'
import { pickSnapshot, rewindLabel } from './rewind'

const at = (min: number) => new Date(Date.UTC(2026, 0, 1, 12, min)).toISOString()
const msg = { content: 'Make the header blue', timestamp: Date.parse(at(10)) }
const row = (id: string, label: string, min: number) => ({ id, label, created_at: at(min) })

describe('rewind', () => {
  it('takes the nearest snapshot that carries this message', () => {
    const rows = [row('old', rewindLabel(msg.content), 2), row('mine', rewindLabel(msg.content), 10), row('other', 'Before: Add a footer', 10)]
    expect(pickSnapshot(rows, msg)?.id).toBe('mine')
  })

  it('gives nothing rather than a version from another turn', () => {
    expect(pickSnapshot([row('other', 'Before: Add a footer', 10)], msg)).toBeNull()
    expect(pickSnapshot([row('late', rewindLabel(msg.content), 30)], msg)).toBeNull()
  })

  it('cuts long messages the same way the saved label does', () => {
    expect(rewindLabel('x'.repeat(80))).toBe('Before: ' + 'x'.repeat(40))
  })
})
