import { describe, expect, it } from 'vitest'
import { readApplication } from './application'

const pdf = () => new File(['%PDF-1.7 test'], 'my cv.pdf')
function form(over: Record<string, string | File | null> = {}) {
  const f = new FormData()
  const good: Record<string, string | File | null> = { name: 'Test Person', email: 't@example.com', phone: '9000000000', city: 'Ahmedabad', languages: 'Gujarati', consent: 'yes', cv: pdf(), ...over }
  for (const [k, v] of Object.entries(good)) if (v !== null) f.append(k, v)
  return f
}

describe('careers application', () => {
  it('accepts a complete application and names the CV after the applicant', async () => {
    const r = await readApplication(form())
    expect(r.ok && r.application.cv.filename).toBe('CV Test Person.pdf')
  })
  it('refuses a missing field or CV', async () => {
    const bad: Record<string, string | null>[] = [{ city: '' }, { consent: null }, { languages: 'French' }, { cv: null }]
    for (const over of bad) {
      expect((await readApplication(form(over))).ok).toBe(false)
    }
  })
  it('refuses a file that is not really a PDF or Word document, or is too large', async () => {
    expect((await readApplication(form({ cv: new File(['MZ program'], 'cv.pdf') }))).ok).toBe(false)
    expect((await readApplication(form({ cv: new File(['%PDF'], 'cv.exe') }))).ok).toBe(false)
    expect((await readApplication(form({ cv: new File(['%PDF', new Uint8Array(4 * 1024 * 1024)], 'cv.pdf') }))).ok).toBe(false)
  })
})
