import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// What a visitor is told when a published address has nothing to show.

type Found = { data: unknown; error: unknown }
let found: Found
let file: unknown
let lookupThrows: boolean

vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => {
    if (lookupThrows) throw new Error('database down')
    const query = { select: () => query, eq: () => query, maybeSingle: async () => found, single: async () => found }
    return { from: () => query, storage: { from: () => ({ download: async () => ({ data: file }) }) } }
  },
}))

beforeEach(() => { found = { data: null, error: null }; file = null; lookupThrows = false })

async function visit() {
  const page = await import('@/app/app/[slug]/page')
  const params = Promise.resolve({ slug: 'some-page' })
  return { html: renderToStaticMarkup(await page.default({ params })), meta: await page.generateMetadata({ params }) }
}
const published = { data: { id: 'p1', name: 'Shop', user_id: 'u', is_demo: false }, error: null }

describe('an unpublished or unknown address', () => {
  it('answers 404 (the page asks Next for it), still keeps the words and stays out of search', async () => {
    const page = await import('@/app/app/[slug]/page')
    const params = Promise.resolve({ slug: 'some-page' })
    // notFound() throws a special error that Next turns into a 404 response.
    await expect(page.default({ params })).rejects.toMatchObject({ digest: expect.stringContaining('404') })
    const meta = await page.generateMetadata({ params })
    expect(meta.title).toBe('This page isn’t available')
    expect(meta.robots).toEqual({ index: false, follow: false })
  })
  it('the 404 page says the page is not available, and promises nothing', async () => {
    const NotFound = (await import('@/app/app/[slug]/not-found')).default
    const html = renderToStaticMarkup(NotFound())
    expect(html).toContain('This page isn’t available')
    expect(html).toContain('may have been unpublished')
    expect(html).not.toMatch(/building|spin/i)
  })
})

describe('a failure on our side', () => {
  // None of these may claim the page is gone.
  it.each([
    ['the lookup returns an error', () => { found = { data: null, error: { message: 'timeout' } } }],
    ['the database cannot be reached', () => { lookupThrows = true }],
    ['the stored page cannot be read', () => { found = published }],
  ])('asks the visitor to reload when %s', async (_what, arrange) => {
    arrange()
    const { html, meta } = await visit()
    expect(html).toContain('This page can’t be loaded right now')
    expect(html).toContain('then reload')
    expect(html).not.toMatch(/building|unpublished/i)
    expect(meta.robots).toEqual({ index: false, follow: false })
  })
})
