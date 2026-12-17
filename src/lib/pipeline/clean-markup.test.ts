import { describe, it, expect } from 'vitest'
import { cleanMarkup } from './slop-gate'

describe('cleaning a free-form page', () => {
  it('removes dashes and shouting from plain words', () => {
    expect(cleanMarkup('<h1 className="x">Fresh bread \u2014 every day!</h1>')).toBe('<h1 className="x">Fresh bread, every day.</h1>')
  })
  it('never touches code', () => {
    for (const code of ['if (!ready) return <div>{a ? b : !c}</div>', 'const x = a !== b', '<p>{ok && !done}</p>', '<input disabled={!name} />', "const s = 'a \u2014 b!'"]) expect(cleanMarkup(code)).toBe(code)
  })
})
