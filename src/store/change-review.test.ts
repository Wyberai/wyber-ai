import { beforeEach, describe, expect, it, vi } from 'vitest'

const persist = vi.fn(async () => true)
vi.mock('@/lib/persist-project', () => ({ persistProjectFiles: (...a: unknown[]) => persist(...(a as [])) }))

import { useEditorStore } from '@/store/editor'
import { useChangeReview } from '@/store/change-review'
import { hunksBetween } from '@/lib/change-review'

const node = (path: string, content: string) => ({ path, content, language: 'typescript' })
const setProject = () => useEditorStore.setState({ project: { id: 'p1', userId: 'u1' } as never })
const files = () => useEditorStore.getState().files

beforeEach(() => {
  persist.mockClear(); persist.mockImplementation(async () => true)
  useChangeReview.setState({ projectId: null, base: null, open: false, selected: null, busy: false, notice: null })
  useEditorStore.getState().setFiles({ 'a.ts': node('a.ts', 'one\ntwo\nthree\nfour\nfive'), 'b.ts': node('b.ts', 'keep me'), 'gone.ts': node('gone.ts', 'was here') })
  setProject()
})

// a build: remember the files, then change them
function build() {
  useChangeReview.getState().capture('p1', files())
  useEditorStore.getState().setFiles({
    'a.ts': node('a.ts', 'one\nTWO\nthree\nfour\nFIVE'),
    'b.ts': node('b.ts', 'keep me'),
    'new.ts': node('new.ts', 'brand new'),
  })
}

describe('change review store', () => {
  it('remembers the files from before the first build and keeps that base across later builds', () => {
    build()
    const first = useChangeReview.getState().base
    useChangeReview.getState().capture('p1', { 'a.ts': { content: 'something else' } })
    expect(useChangeReview.getState().base).toBe(first)
    expect(first?.['a.ts']).toBe('one\ntwo\nthree\nfour\nfive')
  })

  it('undo file puts the earlier text back, saves it, and says so', async () => {
    build()
    await useChangeReview.getState().undoFile('a.ts')
    expect(files()['a.ts'].content).toBe('one\ntwo\nthree\nfour\nfive')
    expect(persist).toHaveBeenCalledTimes(1)
    expect(useChangeReview.getState().notice).toMatchObject({ ok: true })
    expect(useChangeReview.getState().busy).toBe(false)
  })

  it('undo of an added file removes it, undo of a deleted file brings it back', async () => {
    build()
    await useChangeReview.getState().undoFile('new.ts')
    expect('new.ts' in files()).toBe(false)
    await useChangeReview.getState().undoFile('gone.ts')
    expect(files()['gone.ts']?.content).toBe('was here')
  })

  it('undo one change leaves the other change in place', async () => {
    build()
    const base = useChangeReview.getState().base!
    const [first] = hunksBetween(base['a.ts'], files()['a.ts'].content)
    await useChangeReview.getState().undoHunkAt('a.ts', first.id)
    expect(files()['a.ts'].content).toBe('one\ntwo\nthree\nfour\nFIVE')
  })

  it('keeping one change takes it out of the review but leaves the other', () => {
    build()
    const st = useChangeReview.getState()
    const [first] = hunksBetween(st.base!['a.ts'], files()['a.ts'].content)
    st.keepHunkAt('a.ts', first.id)
    const rest = hunksBetween(useChangeReview.getState().base!['a.ts'], files()['a.ts'].content)
    expect(rest).toHaveLength(1)
    expect(rest[0].newLines).toEqual(['FIVE'])
  })

  it('undo all restores every file and ends the review', async () => {
    build()
    await useChangeReview.getState().undoAll()
    expect(files()['a.ts'].content).toBe('one\ntwo\nthree\nfour\nfive')
    expect('new.ts' in files()).toBe(false)
    expect(files()['gone.ts']?.content).toBe('was here')
    expect(useChangeReview.getState().base).toBeNull()
  })

  it('does not claim success when the save fails', async () => {
    build()
    persist.mockImplementation(async () => false)
    await useChangeReview.getState().undoFile('a.ts')
    expect(useChangeReview.getState().notice).toMatchObject({ ok: false })
    expect(useChangeReview.getState().busy).toBe(false)
  })

  it('does not undo lines that were edited after the build', async () => {
    build()
    const base = useChangeReview.getState().base!
    const [first] = hunksBetween(base['a.ts'], files()['a.ts'].content)
    useEditorStore.getState().setFiles({ ...files(), 'a.ts': node('a.ts', 'one\nTWO edited\nthree\nfour\nFIVE') })
    await useChangeReview.getState().undoHunkAt('a.ts', first.id)
    expect(files()['a.ts'].content).toBe('one\nTWO edited\nthree\nfour\nFIVE')
    expect(useChangeReview.getState().notice).toMatchObject({ ok: false })
    expect(persist).not.toHaveBeenCalled()
  })

  it('files the person saved by hand are not reported as AI changes', () => {
    build()
    useEditorStore.getState().setFiles({ ...files(), 'b.ts': node('b.ts', 'my own edit') })
    useChangeReview.getState().acceptPaths(['b.ts'])
    expect(useChangeReview.getState().base!['b.ts']).toBe('my own edit')
  })
})
