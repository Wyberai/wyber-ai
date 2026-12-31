import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { answerOnly, ASK_ONLY_RULE, askOnlySystem, withAskOnlyRule, withNothingChangedNote } from './chat-only'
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

  it('puts the rule after the question', () => {
    expect(withAskOnlyRule('Delete it.')).toBe('Delete it.' + ASK_ONLY_RULE)
    expect(withAskOnlyRule([{ type: 'image' }])).toEqual([{ type: 'image' }, { type: 'text', text: ASK_ONLY_RULE }])
  })

  it('says nothing was changed, once', () => {
    expect(withNothingChangedNote('N.', 'I would delete it.')).toBe('N.\n\nI would delete it.')
    expect(withNothingChangedNote('N.', 'Nothing was changed, because Ask only is on.')).toBe('Nothing was changed, because Ask only is on.')
  })

  it('has a short system prompt, so a question does not pay for the build prompt', () => {
    expect(askOnlySystem(false).length).toBeLessThan(1500)
    expect(askOnlySystem(true)).toContain('React Native')
  })

  it('sends a question to the builder, which reads the files, and never starts a build', () => {
    const panel = fs.readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')
    const dispatch = panel.slice(panel.indexOf('const dispatchTurn'), panel.indexOf('const proceedPastPlanOffer'))
    expect(dispatch.indexOf('if (askOnlyRef.current)')).toBeGreaterThan(-1)
    expect(dispatch.indexOf('if (askOnlyRef.current)')).toBeLessThan(dispatch.indexOf('classifyIntent'))
  })

  it('makes one model call: no planning pass and no memory update', () => {
    const panel = fs.readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')
    expect(panel).toContain('isEditCompletenessEligible = !askOnlyTurn &&')
    expect(panel).toContain('isNewBuildCompletenessEligible = !askOnlyTurn &&')
    expect(fs.readFileSync('src/app/api/generate/route.ts', 'utf8')).toContain('if (isInternalPass || chatOnly) return')
  })

  it('never charges for a question, even if the reply holds a file block', () => {
    const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route.split('if (chatOnly || !generationSucceeded(generatedText, stage)) await settleRefund').length).toBe(4)
  })

  it('is given no tools and is never saved by the server on its own', () => {
    const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route).toContain('const toolParam = chatOnly ? {} : { tools: builderTools }')
    expect(route).not.toMatch(/^\s*tools: builderTools,/m)
    expect(route).toMatch(/chatOnly\s*\?\s*[^:]*:\s*persistGeneratedFiles|!chatOnly[^\n]*persistGeneratedFiles/)
  })
})
