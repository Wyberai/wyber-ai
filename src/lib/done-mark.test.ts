import { describe, expect, it } from 'vitest'
import { markIfUnseen, notifyIfUnseen, MARK } from './done-mark'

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

describe('the finished-build notification', () => {
  const run = (hidden: boolean, permission: string) => {
    const shown: string[] = []
    class Note { static permission = permission; constructor(_: string, o: { body: string }) { shown.push(o.body) } }
    notifyIfUnseen({ hidden, title: MARK + 'Shop' }, Note as unknown as typeof Notification)
    return shown
  }
  it('shows only when allowed and out of sight', () => {
    expect(run(true, 'granted')).toEqual(['Shop'])
    expect(run(false, 'granted')).toEqual([])
    expect(run(true, 'default')).toEqual([])
  })
})
