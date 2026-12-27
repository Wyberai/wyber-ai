import { describe, it, expect } from 'vitest'
import { LANGS, QUESTIONS, TOUR, UI } from './copy'
import { cleanAnswers, destination, memoryFacts, personaFor, tourOrder, viewFor } from './plan'
import { meaningFor } from './meanings'

describe('welcome', () => {
  it('has every question, button and tour step in every language', () => {
    const texts = [...Object.values(UI), ...QUESTIONS.flatMap(q => [q.text, ...q.options.map(o => o.label)]), ...Object.values(TOUR).flatMap(s => [s.title, s.text])]
    for (const t of texts) for (const l of LANGS) expect(t[l.id].length, `${l.id}: ${t.en}`).toBeGreaterThan(0)
    expect(QUESTIONS).toHaveLength(5)
  })
  it('keeps only known questions and allowed answers', () => {
    expect(cleanAnswers({ who: 'student', built: 'a paragraph', work: '  rice   export ', extra: 'x' })).toEqual({ who: 'student', work: 'rice export' })
    expect(cleanAnswers(null)).toEqual({})
  })
  it('sends each person to the right place', () => {
    expect(destination({})).toBe('/dashboard?tour=1')
    expect(destination({ goal: 'website' })).toBe('/dashboard?new=website&tour=1')
    expect(destination({ who: 'freelancer', goal: 'web' })).toBe('/clients?welcome=1')
    expect(viewFor({ built: 'yes' })).toBe('developer')
    expect(viewFor({ who: 'business' })).toBe('simple')
    expect(personaFor({})).toBe('')
  })
  it('remembers in English and notes the chosen language', () => {
    const facts = memoryFacts({ who: 'business', work: 'rice export' }, 'hi').map(f => f.content)
    expect(facts).toContain('They study, sell or work on: rice export')
    expect(facts.join(' ')).toContain('I run a business')
    expect(facts.join(' ')).toContain('Hindi')
  })
  it('shows every tour step once, growth early for a business', () => {
    for (const who of ['business', 'student', 'developer']) expect(new Set(tourOrder(who)).size).toBe(Object.keys(TOUR).length)
    expect(tourOrder('business')[3]).toBe('grow')
  })
  it('explains panel names from the app and buttons of its own', () => {
    expect(meaningFor('History', 'en')).toBe('Save & restore versions')
    expect(meaningFor('  Publish ', 'en')).toContain('online')
    expect(meaningFor('Something unheard of', 'en')).toBe('')
    expect(meaningFor('Delete Salon Booking Hub', 'en')).toContain('Deletes this project')
    expect(meaningFor('Notifications, 3 unread', 'en')).toContain('News')
  })
})
