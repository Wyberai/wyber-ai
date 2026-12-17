import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// 8 Dec 2026: "Fable" was a column heading in Settings and the chat's model tooltip named three models in four languages.
// People see WyberCode names. Only the words on screen are checked: code identifiers and comments may name models.
const root = join(__dirname, '..')
const NAMES = /\b(Fable|Opus|Sonnet|Haiku)\b|फेबल|ಫೇಬಲ್|ఫేబుల్|ஃபேபிள்/

const onScreen = (file: string) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter(line => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line))

const dictionaries = readdirSync(join(root, 'lib/i18n/dict')).filter(f => f.endsWith('.ts') && !f.includes('.test.')).map(f => join(root, 'lib/i18n/dict', f))
const pages = [
  join(root, 'app/docs/ai-agents/bring-your-own-keys/page.tsx'),
  join(root, 'app/settings/settings-client.tsx'),
  join(root, 'components/settings/OwnAiKeyPanel.tsx'),
]

describe('model names stay off the screen', () => {
  it.each([...dictionaries, ...pages])('%s', file => {
    // A dictionary key such as modelClaudeOpus or tierFable is a name in code, not words anyone reads.
    expect(onScreen(file).filter(line => NAMES.test(line))).toEqual([])
  })

  it('the builder is never told to invent a real-looking domain', () => {
    const route = readFileSync(join(root, 'app/api/generate/route.ts'), 'utf8')
    expect(route).not.toMatch(/invent a plausible domain|plausible-brand-domain|https:\/\/brand\.com/)
  })
})
