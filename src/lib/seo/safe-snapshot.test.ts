import { describe, it, expect } from 'vitest'
import { safeSnapshot } from './safe-snapshot'

describe('published page text copy', () => {
  it('keeps what the copy is meant to contain', () => {
    const s = '<h1>Shop</h1><p>We sell &lt;rice&gt;.</p><ul><li><a href="https://x.com/a?b=1&amp;c=2">link</a></li></ul><br><img alt="Bag" src="https://x.com/b.png">'
    expect(safeSnapshot(s)).toBe(s)
  })
  it.each([
    '</noscript><script>alert(1)</script>',
    '<p>hi</p></noscript><img src=x onerror=alert(1)>',
    '<script>x</script>',
    '<a href="javascript:alert(1)">x</a>',
    '<p onclick="x">hi</p>',
    '<img alt="a" src="https://x" onerror="y">',
    '<iframe src="https://x"></iframe>',
    '<!-- --><svg/onload=alert(1)>',
  ])('drops a copy containing %s', bad => {
    expect(safeSnapshot(`<h1>ok</h1>${bad}`)).toBeNull()
  })
  it('forgives half a tag left by the size limit', () => {
    expect(safeSnapshot('<p>text</p><h')).toBe('<p>text</p>')
  })
  it('returns nothing for nothing', () => {
    expect(safeSnapshot(null)).toBeNull()
    expect(safeSnapshot('')).toBeNull()
  })
})
