import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { isExactRequest, exactSystemPrompt } from './exact-request'

describe('an exact request', () => {
  it.each([
    'create a water droplet using HTML', 'Create a water droplet using HTML.', 'make a bouncing ball with css only', 'draw a sunset using svg',
    'please create a loading spinner in pure CSS', 'can you make a glowing orb with HTML and CSS', 'just a rotating cube, nothing else',
    'animate falling snow using canvas', 'make only a heartbeat animation', 'create just one button that shakes',
  ])('%s', prompt => expect(isExactRequest(prompt)).toBe(true))
})

describe('everything else is built as before', () => {
  it.each([
    'create a website for my bakery using html', 'build me a todo app using HTML and CSS', 'a landing page using only CSS',
    'create a dashboard with canvas charts', 'make a booking system, nothing else', 'just a simple shop', 'create a portfolio in html',
    'create a water droplet', 'a website for a dental clinic', 'make an app', 'using html', 'water droplet using html is broken, fix it',
    'make a page for customers using html', 'create an invoice tracker with only the basics',
    `create a water droplet using HTML ${'and make it very detailed '.repeat(12)}`, '', '   ',
  ])('%j', prompt => expect(isExactRequest(prompt)).toBe(false))
})

describe('what an exact build is told', () => {
  it('asks for only the thing, and keeps the file format', () => {
    const prompt = exactSystemPrompt('\nOUTPUT FORMAT HERE')
    expect(prompt).toContain('Build only what was asked')
    expect(prompt.endsWith('OUTPUT FORMAT HERE')).toBe(true)
    expect(prompt).not.toMatch(/testimonial|pricing section/i)
  })

  const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
  const chat = fs.readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')
  it('only on a first build, never for a mobile app or a repair', () => {
    expect(route).toContain("const exactRequest = isNewBuild && stage === 'full' && !selfHeal && projectType !== 'mobile' && isExactRequest(prompt)")
  })
  it('uses no template build and no extras', () => {
    expect(route.match(/!exactRequest && /g)).toHaveLength(4)
    expect(route).toContain('if (exactRequest) staticSystemPrompt = exactSystemPrompt(')
    expect(route).toContain("(exactRequest ? [knowledgeContext, userRulesPrompt(personalRules)] : perRequestParts).filter(Boolean).join('')")
  })
  it('is not planned into screens, or “fixed” into a website afterwards', () => {
    expect(chat).toContain('const exactBuild = !hasGeneratedFiles && projectType !== \'mobile\' && isExactRequest(userMsg)')
    expect(chat).toContain('(launchQaOn && qaFirstBuild)) && qaEligible && !exactBuild')
  })
})
