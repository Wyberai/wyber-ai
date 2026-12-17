import { describe, it, expect } from 'vitest'
import { ownAiFailureNote } from './own-ai-failure'

describe('what a person sees when their own AI refuses', () => {
  it('a wrong model name says so, with the provider’s words', () => {
    const note = ownAiFailureNote({ status: 404, message: '404 {"type":"error","error":{"type":"not_found_error","message":"model: claude-x-1"}}' })
    expect(note).toContain('could not find that model')
    expect(note).toContain('model: claude-x-1')
    expect(note).toContain('Settings → API Keys')
  })
  it('a rejected key, a spent balance and an outage each get their own sentence', () => {
    expect(ownAiFailureNote({ status: 401, message: 'bad' })).toContain('did not accept the key')
    expect(ownAiFailureNote({ status: 429, message: 'slow down' })).toContain('balance there has run out')
    expect(ownAiFailureNote({ status: 503, message: 'down' })).toContain('had a problem')
  })
  it('never repeats anything that looks like a key', () => {
    const note = ownAiFailureNote({ status: 401, message: 'Incorrect API key provided: sk-proj-abcdefghijklmnop1234' })
    expect(note).not.toContain('sk-proj-abcdefghijklmnop1234')
    expect(note).toContain('[key]')
  })
  it('still says something useful when the error has no status or words', () => {
    expect(ownAiFailureNote(undefined)).toContain('stopped the build')
  })
})
