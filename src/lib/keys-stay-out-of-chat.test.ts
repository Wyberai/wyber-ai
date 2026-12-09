import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { redactDeep, redactSecrets } from './redact-secrets'

const jwt = (role: string) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role, iss: 'supabase' })).toString('base64url'), 'c2lnbmF0dXJlLW5vdC1yZWFs'].join('.')

describe('keys never travel on from a typed message', () => {
  it('hides a service key or a signed-in token, and leaves the public one', () => {
    expect(redactSecrets('use ' + jwt('service_role')).text).not.toContain('eyJ')
    expect(redactSecrets('http://localhost:3000/#access_token=' + jwt('authenticated') + '&refresh_token=4qj5uv3h6fm5').text).not.toMatch(/eyJ|4qj5uv3h6fm5/)
    expect(redactSecrets('the anon key is ' + jwt('anon')).text).toContain(jwt('anon'))
  })
  it('leaves an attached picture alone', () => {
    const picture = 'data:image/png;base64,' + 'AIzaSyD9x'.repeat(50)
    expect(redactDeep({ image: picture }).image).toBe(picture)
  })
  it.each([
    'chat', 'assist', 'canvas-chat', 'support', 'support/escalate', 'plan', 'websites/plan', 'voice/brief', 'projects/auto-name',
    'generate-agent', 'generate-canvas', 'generate-flow', 'ai-employees/interview', 'brief/[token]', 'portal/[slug]/review', 'preview-comments',
    'generate', 'projects/messages',
  ])('%s cleans what was typed', route => {
    const file = `src/app/api/${route}/route.ts`
    expect(existsSync(file)).toBe(true)
    expect(readFileSync(file, 'utf8')).toMatch(/redactDeep\(/)
  })
  it.each(['shared/WyberChatbot', 'shared/SupportChat', 'editor/CanvasChat'])('%s hides a key before showing it back', box => {
    expect(readFileSync(`src/components/${box}.tsx`, 'utf8')).toContain('redactText(')
  })
  it('never cleans the places where a key is meant to be entered', () => {
    for (const route of ['secrets', 'own-key', 'app-functions/payments', 'connectors']) {
      expect(readFileSync(`src/app/api/${route}/route.ts`, 'utf8')).not.toContain('redactDeep')
    }
  })
})
