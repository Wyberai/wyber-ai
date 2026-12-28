import { describe, expect, it } from 'vitest'
import { ASK_LANG, askBlock, hasAskBlock, parseAskBlockBody, toAsk } from './ask'
import { explainableNoChange } from '@/lib/no-change-reply'

const ask = { question: 'Who signs in?', options: ['Only me', 'My customers'] }

describe('a question from the builder', () => {
  it('needs a question and two to four different answers', () => {
    expect(toAsk({ question: 'Q', options: ['a'] })).toBeNull()
    expect(toAsk({ question: '', options: ['a', 'b'] })).toBeNull()
    expect(toAsk({ question: 'Q', options: 'a,b' })).toBeNull()
    expect(toAsk({ question: 'Q', options: ['a', 'a', 'b', 'c', 'd', 'e'] })?.options).toEqual(['a', 'b', 'c', 'd'])
  })

  it('cannot break out of its block', () => {
    const made = toAsk({ question: 'Pick ``` <script>', options: ['a`', 'b'] })!
    expect(made.question).not.toMatch(/[`<>]/)
    expect(parseAskBlockBody(askBlock(made).split('\n')[2])).toEqual(made)
  })

  it('counts as an answer, not as a turn that did nothing', () => {
    const reply = askBlock(ask)
    expect(hasAskBlock(reply)).toBe(true)
    expect(explainableNoChange(reply)).toContain(ASK_LANG)
    expect(explainableNoChange('[progress: Updating your app]\n' + reply)).not.toContain('[progress')
  })
})
