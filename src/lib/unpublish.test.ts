import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import { NextRequest } from 'next/server'

// Taking a published page down, against a made-up database and file store.

let user: { id: string } | null
let mayEdit: boolean
let hideFails: boolean
let removeFails: boolean
let steps: string[]
let removed: string[]
let hidden: unknown

const db = () => ({
  auth: { getUser: async () => ({ data: { user } }) },
  from: () => ({
    update: (values: unknown) => ({
      eq: async () => {
        steps.push('hide')
        if (hideFails) return { error: { message: 'boom' } }
        hidden = values
        return { error: null }
      },
    }),
  }),
  storage: {
    from: () => ({
      remove: async (paths: string[]) => {
        steps.push('remove')
        if (removeFails) return { error: { message: 'boom' } }
        removed = paths
        return { error: null }
      },
    }),
  },
})
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db(), createServiceClient: () => db() }))
vi.mock('@/lib/project-access', () => ({ canEditProject: async () => mayEdit }))

beforeEach(() => {
  user = { id: 'me' }; mayEdit = true; hideFails = false; removeFails = false
  steps = []; removed = []; hidden = null
})

async function unpublish() {
  const { DELETE } = await import('@/app/api/publish/route')
  const res = await DELETE(new NextRequest('https://x.test/api/publish', { method: 'DELETE', body: JSON.stringify({ projectId: 'p1' }) }))
  return res.status
}

describe('unpublish', () => {
  it('hides the page first, then removes every stored copy', async () => {
    expect(await unpublish()).toBe(200)
    expect(steps).toEqual(['hide', 'remove'])
    expect(hidden).toEqual({ published_url: null, is_public: false })
    for (const file of ['index.html', 'previous.html', 'snapshot.html']) expect(removed).toContain(`p1/${file}`)
    // The first call loads the whole route, which can take several seconds when the machine is busy running every other test.
  }, 30_000)
  it('refuses a signed-out visitor', async () => {
    user = null
    expect(await unpublish()).toBe(401)
    expect(steps).toEqual([])
  })
  it('refuses someone who may not change the project', async () => {
    mayEdit = false
    expect(await unpublish()).toBe(404)
    expect(steps).toEqual([])
  })
  it('does not report success, or remove anything, when the page could not be hidden', async () => {
    hideFails = true
    expect(await unpublish()).toBe(500)
    expect(steps).toEqual(['hide'])
  })
  it('does not report success when the stored copies stay behind', async () => {
    removeFails = true
    expect(await unpublish()).toBe(500)
  })
})

describe('the editor', () => {
  const read = (path: string) => fs.readFileSync(path, 'utf8')
  it('offers Unpublish for a published page', () => {
    const bar = read('src/components/editor/TopBar.tsx')
    expect(bar).toContain('<UnpublishButton projectId={projectId} disabled={deploying} onDone={handleUnpublished} />')
  })
  it('knows a page is already published when it opens', () => {
    expect(read('src/components/editor/TopBar.tsx')).toContain("useState(initialPublishedUrl ?? '')")
    expect(read('src/components/editor/IDELayout.tsx')).toContain('initialPublishedUrl={initialProject?.is_public ? initialProject.published_url : null}')
  })
  it('asks before it takes the page down', () => {
    const button = read('src/components/editor/UnpublishButton.tsx')
    // The only click that sends the request is the one on the confirm button.
    expect(button.match(/onClick=\{run\}/g)).toHaveLength(1)
    expect(button.indexOf('onClick={run}')).toBeGreaterThan(button.indexOf("t('unpublishWarning')"))
  })
})
