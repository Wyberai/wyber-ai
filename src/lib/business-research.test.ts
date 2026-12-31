import { describe, expect, it } from 'vitest'
import { researchPrompt, tidyBrief } from './business-research'

describe('looking a business up', () => {
  it('asks for found facts only, and strips citation marks', () => {
    expect(researchPrompt('Asha Salon, Surat')).toContain('never guess')
    expect(tidyBrief('<cite index="1">Open 9 to 7</cite>')).toBe('Open 9 to 7')
  })
})
