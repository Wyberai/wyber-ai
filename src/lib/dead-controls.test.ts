import { describe, it, expect } from 'vitest'
import { findDeadControls } from './dead-controls'
import { scanLaunchReadiness } from './launch-readiness'

const find = (code: string) => findDeadControls({ 'src/App.tsx': code })

describe('controls that do nothing', () => {
  it.each([
    '<a href="#">Pricing</a>',
    "<a className='x' href=''>Docs</a>",
    '<a href={"#"}>Docs</a>',
  ])('reports %s', code => expect(find(code)).toMatchObject([{ what: 'link that goes nowhere' }]))

  it.each(['<button onClick={() => {}}>Buy</button>', '<Pressable onPress={ () => { } } />'])('reports %s', code =>
    expect(find(code)).toMatchObject([{ what: 'click that does nothing' }]))

  it.each([
    '<a href="#features">Features</a>',
    '<a href="/pricing">Pricing</a>',
    '<a href="#" onClick={e => { e.preventDefault(); go() }}>Go</a>',
    '<a href="#" {...props}>x</a>',
    '<button onClick={() => { save() }}>Save</button>',
    '<button type="submit">Send</button>',
    '{/* <a href="#">old</a> */}',
    '// <a href="#">old</a>',
  ])('leaves %s alone', code => expect(find(code)).toEqual([]))

  it('gives the file and line, and ignores files that are not screens', () => {
    expect(find('const a = 1\n\n<a href="#">x</a>')).toEqual([{ file: 'src/App.tsx', line: 3, what: 'link that goes nowhere' }])
    expect(findDeadControls({ 'src/lib/x.ts': '"<a href="#">"' })).toEqual([])
  })

  it('is part of the readiness scan', () => {
    const bad = scanLaunchReadiness({ 'src/App.tsx': '<a href="#">x</a>' }).checks.find(c => c.id === 'dead-controls')!
    expect(bad.severity).toBe('medium')
    expect(bad.detail).toContain('src/App.tsx line 1')
    const good = scanLaunchReadiness({ 'src/App.tsx': '<a href="/x">x</a>' }).checks.find(c => c.id === 'dead-controls')!
    expect(good.severity).toBe('good')
  })
})
