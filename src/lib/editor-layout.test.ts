import { describe, it, expect } from 'vitest'
import fs from 'node:fs'

// Two faults found by using the editor signed in. Neither breaks a build or a type check, so they are held here.
const read = (path: string) => fs.readFileSync(path, 'utf8')

describe('a tall pop-up can be scrolled', () => {
  const rule = read('src/app/globals.css').match(/\.dialog-content \{[^}]*\}/)?.[0] ?? ''
  it('is never taller than the screen', () => expect(rule).toMatch(/max-height:\s*calc\(100d?vh - \d+px\)/))
  it('scrolls what does not fit', () => expect(rule).toMatch(/overflow-y:\s*auto/))
})

describe('the desktop code view', () => {
  it('shows the list of files next to the editor', () => {
    const layout = read('src/components/editor/IDELayout.tsx')
    const codeView = layout.slice(layout.indexOf('{showCode && ('), layout.indexOf('aria-label="Preview"', layout.indexOf('{showCode && (')))
    for (const part of ['<FileTree />', '<TabBar />', '<CodeEditor />']) expect(codeView).toContain(part)
  })
  it('lays each open file out in one row, with its close button', () =>
    expect(read('src/app/globals.css').match(/^\.tab \{[^}]*\}/m)?.[0] ?? '').toMatch(/display:\s*flex/))
  it('opens files and folders with buttons, so a keyboard works too', () => {
    const tree = read('src/components/editor/FileTree.tsx')
    // folder, file, the lock beside each file, and a search result
    expect(tree.match(/<button\b/g)).toHaveLength(4)
    // Nothing else is clickable, which also keeps out a "+" that did nothing.
    expect(tree.match(/<(div|span)\b[^>]*(onClick|cursor: 'pointer')/g)).toBeNull()
    expect(tree).not.toMatch(/>\+</)
  })
})
