import { describe, expect, it } from 'vitest'
import { LINES_PER_SLIDE, slidesOf, toPrintPage, toSlides } from './md-print'

const doc = '# Salon\n\nWhat it is.\n\n## Screens\n' + Array.from({ length: 9 }, (_, i) => `- Screen ${i}`).join('\n') + '\n\n## Code\n```\n<script>x</script>\n```\n'

describe('project document as a page and as slides', () => {
  it('escapes what the project holds', () => {
    const page = toPrintPage(doc, '<Salon>')
    expect(page).not.toContain('<script>x')
    expect(page).toContain('&lt;script&gt;x')
    expect(page).toContain('<title>&lt;Salon&gt;</title>')
  })
  it('makes a slide per heading and runs long ones on', () => {
    const slides = slidesOf(doc)
    expect(slides.map(s => s.title)).toEqual(['Salon', 'Screens', 'Screens'])
    expect(slides[1].body).toHaveLength(LINES_PER_SLIDE)
    expect(toSlides(doc, 'Salon').match(/<section>/g)).toHaveLength(3)
  })
})
