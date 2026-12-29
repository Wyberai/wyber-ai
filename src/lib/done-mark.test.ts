import { describe, expect, it } from 'vitest'
import { markIfUnseen, MARK } from './done-mark'

const fake = (hidden: boolean) => {
  let listener: (() => void) | null = null
  const doc = { hidden, title: 'Shop', addEventListener: (_: string, f: unknown) => { listener = f as () => void }, removeEventListener: () => { listener = null } }
  return { doc: doc as unknown as Document & { hidden: boolean }, comeBack: () => { (doc as { hidden: boolean }).hidden = false; listener?.() } }
}

describe('the finished-build mark', () => {
  it('marks a hidden tab once and clears it on return', () => {
    const { doc, comeBack } = fake(true)
    markIfUnseen(doc); markIfUnseen(doc)
    expect(doc.title).toBe(MARK + 'Shop')
    comeBack()
    expect(doc.title).toBe('Shop')
  })

  it('leaves a tab being looked at alone', () => {
    const { doc } = fake(false)
    markIfUnseen(doc)
    expect(doc.title).toBe('Shop')
  })
})
