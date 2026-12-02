import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { friendlyCreditReason } from './credit-reason'

describe('credit history wording', () => {
  it('turns the stored refund string into plain words, without ids or pipes', () => {
    expect(friendlyCreditReason('refund:Empty Generation|Full|Smaller Edit|P=8e375cd6')).toBe('Refund: empty generation')
    expect(friendlyCreditReason('refund:build-failed')).toBe('Refund: build failed')
    expect(friendlyCreditReason('Refund:')).toBe('Refund')
  })
  it('reads ordinary reasons as sentences', () => {
    expect(friendlyCreditReason('free-pass-plan')).toBe('Free pass plan')
    expect(friendlyCreditReason('web-build')).toBe('Web build')
    expect(friendlyCreditReason('build-image-gen')).toBe('Build image gen')
  })
  it('drops a project id tacked on after a pipe', () => {
    expect(friendlyCreditReason('small-edit|P=abc12345')).toBe('Small edit')
  })
  it('never fails on empty input', () => {
    expect(friendlyCreditReason('')).toBe('Credit change')
    expect(friendlyCreditReason(undefined)).toBe('Credit change')
    expect(friendlyCreditReason(null)).toBe('Credit change')
  })
  it('is used by both lists in Settings', () => {
    const src = readFileSync('src/app/settings/settings-client.tsx', 'utf8')
    expect(src.match(/friendlyCreditReason\(/g)?.length).toBeGreaterThanOrEqual(2)
  })
})
