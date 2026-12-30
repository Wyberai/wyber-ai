import { describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { send } = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('@/lib/email', () => ({ sendCareerApplication: send }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed: true, remaining: 1 }) }))

import { POST } from './route'

function post() {
  const f = new FormData()
  for (const [k, v] of Object.entries({ name: 'Test Person', email: 't@example.com', phone: '9000000000', city: 'Ahmedabad', languages: 'Hindi', consent: 'yes' })) f.append(k, v)
  f.append('cv', new File(['%PDF-1.7 test'], 'cv.pdf'))
  return POST(new NextRequest('http://localhost/api/careers/apply', { method: 'POST', body: f }))
}

describe('POST /api/careers/apply', () => {
  it('emails a complete application with the CV', async () => {
    send.mockResolvedValueOnce({ id: '1' })
    expect((await post()).status).toBe(200)
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ name: 'Test Person', cv: expect.objectContaining({ content_type: 'application/pdf' }) }))
  })
  it('tells the applicant when the email cannot be sent', async () => {
    send.mockRejectedValueOnce(new Error('down'))
    expect((await post()).status).toBe(502)
  })
})
