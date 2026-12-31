import { describe, expect, it } from 'vitest'
import { answerText, researchPrompt, tidyBrief } from './business-research'

describe('looking a business up', () => {
  it('drops what was said before searching', () => {
    expect(answerText([{ type: 'text', text: 'I will search.' }, { type: 'server_tool_use' }, { type: 'web_search_tool_result' }, { type: 'text', text: 'Open ' }, { type: 'text', text: '9 to 7' }])).toBe('Open 9 to 7')
    expect(answerText([{ type: 'text', text: 'Nothing found.' }])).toBe('Nothing found.')
  })
  it('asks for found facts only, and strips citation marks', () => {
    expect(researchPrompt('Asha Salon, Surat')).toContain('never guess')
    expect(tidyBrief('<cite index="1">Open 9 to 7</cite>')).toBe('Open 9 to 7')
  })
})
