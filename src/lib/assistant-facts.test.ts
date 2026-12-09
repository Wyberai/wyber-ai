// Every chat people talk to must carry the same answer about its model, and know what the product does now.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ASSISTANT_FACTS, PRODUCT_FACTS } from './assistant-facts'
import { techFacts } from './tech-facts'

describe('what the chats are told', () => {
  it('website, support and editor chats get the model answer and the product facts', () => {
    for (const route of ['chat', 'support', 'assist']) expect(readFileSync(`src/app/api/${route}/route.ts`, 'utf8'), route).toContain('${ASSISTANT_FACTS}')
    expect(readFileSync('src/app/api/canvas-chat/route.ts', 'utf8')).toContain('${MODEL_ANSWER}')
  })
  it('names no outside provider, and never asks the assistant to deny one', () => {
    expect(ASSISTANT_FACTS).not.toMatch(/Anthropic|Claude|OpenAI|Gemini/)
    expect(ASSISTANT_FACTS).toMatch(/never deny being any particular model/)
  })
  it('knows the downloads the editor offers', () => {
    for (const word of ['WordPress theme', 'Vue', 'Flutter', 'Next.js', 'one HTML file']) expect(PRODUCT_FACTS).toContain(word)
    // The same things the Technology card still calls missing, and nothing it offers.
    for (const missing of techFacts('website').notAvailableYet) expect(PRODUCT_FACTS.toLowerCase()).toContain(missing.toLowerCase().replace(/^a /, ''))
  })
})
