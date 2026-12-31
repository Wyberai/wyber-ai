import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

const read = (p: string) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')

describe('found in the review of the editor changes', () => {
  const chat = read('src/components/editor/ChatPanel.tsx')

  it('limits free questions before anything is charged', () => {
    const route = read('src/app/api/generate/route.ts')
    const guard = route.indexOf('if (chatOnly && !ownKeyInUse())')
    expect(guard).toBeGreaterThan(0)
    expect(guard).toBeLessThan(route.indexOf('const actionType = '))
  })

  it('saves no version for a question, and never treats a planned build as one', () => {
    expect(chat).toContain('if (!askOnlyTurn && Object.keys(files ?? {}).length > 0 && resolvedProjectId')
    expect(chat).toContain('useEditorStore.setState({ answeringOnly: false });')
  })

  it('keeps what is being typed when a queued message is sent', () => {
    expect(chat).toContain('draftRef.current = typing')
  })
})
