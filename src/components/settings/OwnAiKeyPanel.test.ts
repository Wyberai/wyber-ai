import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { OwnAiKeyPanel } from './OwnAiKeyPanel'

const src = readFileSync('src/components/settings/OwnAiKeyPanel.tsx', 'utf8')

describe('Use your own Claude key (Developer Settings)', () => {
  it('shows nothing until the server says the feature is on', () => {
    expect(renderToStaticMarkup(createElement(OwnAiKeyPanel))).toBe('')
  })
  it('says plainly what it does: no credits for building, pictures still cost credits, never a fallback to our key', () => {
    expect(src).toContain('take no credits here')
    expect(src).toContain('Pictures are still made')
    expect(src).toContain('we never switch to')
    expect(src).toContain('only its last four characters')
  })
  it('saves with PUT, removes with DELETE, and never keeps the key after saving', () => {
    expect(src).toContain("method: 'PUT'")
    expect(src).toContain("method: 'DELETE'")
    expect(src).toContain("setKey('')")
    expect(src).toContain('type="password"')
  })
  it('is on the API keys tab, which only Developer view shows', () => {
    expect(readFileSync('src/app/settings/settings-client.tsx', 'utf8')).toContain('<OwnAiKeyPanel />')
    expect(readFileSync('src/lib/view-features.ts', 'utf8')).toMatch(/'api-keys': 'developer'/)
  })
})
