// The app inside the preview is code we did not write. A message from it may move things on screen; it must never
// write to the project or ask the builder to change it, and nothing else may speak for it.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isFromFrame } from './preview-sandbox'

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
const from = (source: unknown) => ({ source }) as unknown as MessageEvent

describe('isFromFrame', () => {
  const win = {}
  const frame = { contentWindow: win } as unknown as HTMLIFrameElement

  it('accepts only the frame\'s own window', () => {
    expect(isFromFrame(from(win), frame)).toBe(true)
    expect(isFromFrame(from({}), frame)).toBe(false)
    expect(isFromFrame(from(null), frame)).toBe(false)
  })

  it('accepts nothing when there is no frame or no window', () => {
    expect(isFromFrame(from(null), null)).toBe(false)
    expect(isFromFrame(from(null), { contentWindow: null } as unknown as HTMLIFrameElement)).toBe(false)
  })
})

describe('editor listeners for preview messages', () => {
  it.each(['src/components/editor/PreviewPanel.tsx', 'src/components/editor/DeviceFrame.tsx'])('%s checks who sent the message', file => {
    expect(read(file)).toMatch(/if \(!isFromFrame\(e, \w+Ref\.current\)\) return/)
  })

  it('the first-build probe takes a reply only from the window it asked', () => {
    expect(read('src/lib/verification/run-probe.ts')).toContain('if (e.source !== win) return')
  })

  it('the preview cannot write project files with a message', () => {
    expect(read('src/components/editor/PreviewPanel.tsx')).not.toContain('wyber-text-committed')
  })
})
