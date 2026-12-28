import { describe, expect, it } from 'vitest'
import { searchChat } from './search-chat'

const msg = (id: string, content: string) => ({ id, role: 'user', content, timestamp: 1 })

describe('searching a chat', () => {
  const chat = [msg('1', 'Delivery fee is 40 rupees'), msg('2', 'Make it blue'), msg('3', 'Change the delivery fee to 60\n<file path="a">secretword</file>')]

  it('finds every word, newest first, and marks the match', () => {
    const hits = searchChat(chat, 'FEE delivery')
    expect(hits.map(h => h.id)).toEqual(['3', '1'])
    expect(hits[1].match).toBe('fee')
  })

  it('does not search inside code, or on one letter', () => {
    expect(searchChat(chat, 'secretword')).toEqual([])
    expect(searchChat(chat, 'a')).toEqual([])
  })
})
