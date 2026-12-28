import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { answerOnly } from './chat-only'
import { parseEditBlocks, parseGenerationOutput } from './file-parser'

describe('Ask only', () => {
  it('leaves nothing that could change the project, even when cut off', () => {
    const reply = 'Here is why.\n<file path="src/A.tsx">\nx\n</file>\n<edit path="src/B.tsx">\n<<<<<<< SEARCH\na\n=======\nb\n>>>>>>> REPLACE\n</edit>\n/* SQL TO RUN IN SUPABASE\ndrop table x;\n*/\n<file path="src/C.tsx">\nunfinished'
    const out = answerOnly(reply)
    expect(out.trim()).toBe('Here is why.')
    expect(parseGenerationOutput(out).files).toEqual([])
    expect(parseEditBlocks(out)).toEqual([])
  })

  it('keeps an ordinary answer', () => {
    const text = 'The total is added up in the invoice screen.\n\nNothing was changed.'
    expect(answerOnly(text)).toBe(text)
  })

  it('is given no tools and is never saved by the server on its own', () => {
    const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route).toContain("tool_choice: { type: 'none' as const }")
    expect(route).toMatch(/chatOnly\s*\?\s*[^:]*:\s*persistGeneratedFiles|!chatOnly[^\n]*persistGeneratedFiles/)
  })
})
