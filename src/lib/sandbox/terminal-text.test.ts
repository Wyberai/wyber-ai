import { describe, expect, it } from 'vitest'
import { addInfo, appendOutput, toSpans, type Line } from './terminal-text'

const text = (l: Line) => l.spans.map(s => s.text).join('')

describe('toSpans', () => {
  it('turns colour codes into coloured spans and resets', () => {
    expect(toSpans('plain \u001b[31mred\u001b[0m after')).toEqual([{ text: 'plain ' }, { text: 'red', color: '#f87171' }, { text: ' after' }])
    expect(toSpans('\u001b[1;32mok\u001b[22m still green\u001b[39m none')).toEqual([{ text: 'ok', color: '#4ade80', bold: true }, { text: ' still green', color: '#4ade80' }, { text: ' none' }])
  })
  it('drops cursor movement and other escapes instead of showing them', () => {
    expect(toSpans('a\u001b[2Kb\u001b[1Ac\u001b]0;title\u0007d')).toEqual([{ text: 'abcd' }])
  })
})

describe('appendOutput', () => {
  it('splits on newlines and keeps a partial line open until it is finished', () => {
    let l: Line[] = []
    l = appendOutput(l, 'stdout', 'hello wor')
    expect(l.map(text)).toEqual(['hello wor'])
    l = appendOutput(l, 'stdout', 'ld\nsecond\n')
    expect(l.map(text)).toEqual(['hello world', 'second'])
  })
  it('lets a progress line overwrite itself with carriage returns', () => {
    let l: Line[] = []
    l = appendOutput(l, 'stdout', 'downloading 10%\rdownloading 50%\rdownloading 100%\n')
    expect(l.map(text)).toEqual(['downloading 100%'])
  })
  it('treats Windows line endings as one newline', () => {
    expect(appendOutput([], 'stdout', 'a\r\nb\r\n').map(text)).toEqual(['a', 'b'])
  })
  it('marks which stream a line came from, and starts a new line when the stream changes', () => {
    let l = appendOutput([], 'stdout', 'out')
    l = appendOutput(l, 'stderr', 'err\n')
    expect(l.map(x => x.stream)).toEqual(['stdout', 'stderr'])
    expect(l.map(text)).toEqual(['out', 'err'])
  })
  it('keeps only the newest lines', () => {
    const l = appendOutput([], 'stdout', Array.from({ length: 50 }, (_, i) => 'line' + i).join('\n') + '\n', 10)
    expect(l).toHaveLength(10)
    expect(text(l[9])).toBe('line49')
  })
  it('adds an info line after what is there', () => {
    const l = addInfo(appendOutput([], 'stdout', 'partial'), 'done')
    expect(l.map(text)).toEqual(['partial', 'done'])
    expect(l[1].stream).toBe('info')
  })
})
