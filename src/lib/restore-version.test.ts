// Restoring from the top bar changed the screen and never saved.
import fs from 'node:fs'
import { describe, it, expect, vi } from 'vitest'

const store = { setFiles: vi.fn(), setHasGeneratedFiles: vi.fn(), project: { userId: 'u1' } }
const save = vi.fn(async () => true)
vi.mock('@/store/editor', () => ({ useEditorStore: { getState: () => store } }))
vi.mock('@/lib/persist-project', () => ({ persistProjectFiles: save }))

describe('restoring a version', () => {
  it('shows the files and saves them to the project', async () => {
    const { restoreVersion } = await import('./restore-version')
    expect(await restoreVersion('p1', { 'src/index.css': 'a{}', 'index.html': { content: '<p>' } })).toBe(true)
    const files = { 'src/index.css': { path: 'src/index.css', content: 'a{}', language: 'css' }, 'index.html': { path: 'index.html', content: '<p>', language: 'html' } }
    expect(store.setFiles).toHaveBeenCalledWith(files)
    expect(save).toHaveBeenCalledWith('p1', files, 'u1')
  })

  it('is what both restore buttons use', () => {
    for (const file of ['src/components/editor/TopBar.tsx', 'src/components/editor/VersionHistory.tsx']) {
      expect(fs.readFileSync(file, 'utf8'), file).toContain('await restoreVersion(projectId,')
    }
  })
})
