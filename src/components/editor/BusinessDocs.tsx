'use client'
// A price list to print and a Google ad sheet, both made in the browser from the words already in the app.
import { useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { adSheet, pricedItems, priceList, quotation, type Priced } from '@/lib/app-facts'

export function printPage(html: string) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); setTimeout(() => frame.remove(), 60_000) }
  frame.srcdoc = html
  document.body.appendChild(frame)
}

export function BusinessDocs() {
  const [note, setNote] = useState('')
  const [quote, setQuote] = useState<{ items: Priced[]; count: number[]; customer: string } | null>(null)
  const now = () => { const s = useEditorStore.getState(); return { name: s.project?.name ?? 'Project', files: s.files as Record<string, unknown> } }
  const prices = async () => {
    const { name, files } = now()
    const items = pricedItems(files)
    if (!items.length) { setNote('No items with a written price were found in your app.'); return }
    const { toPrintPage } = await import('@/lib/md-print')
    printPage(toPrintPage(priceList(name, items), `${name} price list`))
    setNote(`${items.length} items. Check them before sharing.`)
  }
  const startQuote = () => {
    const items = pricedItems(now().files)
    if (!items.length) { setNote('No items with a written price were found in your app.'); return }
    setQuote(quote ? null : { items, count: items.map(() => 0), customer: '' })
  }
  const printQuote = async () => {
    if (!quote || !quote.count.some(n => n > 0)) { setNote('Put a quantity against at least one item.'); return }
    const { toPrintPage } = await import('@/lib/md-print')
    const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    printPage(toPrintPage(quotation(now().name, quote.customer, date, quote.items.map((item, i) => ({ ...item, quantity: quote.count[i] }))), 'Quotation'))
    setNote('Check it before sending.')
  }
  const ads = () => {
    const { name, files } = now()
    const sheet = adSheet(name, files)
    const url = URL.createObjectURL(new Blob([sheet.csv], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'google-ad-text.csv'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNote(`${sheet.headlines} headlines and ${sheet.descriptions} descriptions, taken from your app. Google needs at least 3 and 2.`)
  }
  const style = { width: '100%', justifyContent: 'center', fontSize: 12 } as const
  const box = { background: 'var(--bg-elevated)', border: '1px solid var(--ide-border)', borderRadius: 6, padding: '4px 8px', color: 'var(--ide-text)', fontSize: 12 } as const
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={prices} style={style}>↓ Price list to print</button>
      <button type="button" className="btn btn-ghost" onClick={ads} style={style}>↓ Google ad text (spreadsheet)</button>
      <button type="button" className="btn btn-ghost" aria-expanded={!!quote} onClick={startQuote} style={style}>Make a quotation</button>
      {quote && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto', flexShrink: 0 }}>
          <input aria-label="Customer name" placeholder="Customer name (optional)" maxLength={80} value={quote.customer} onChange={e => setQuote({ ...quote, customer: e.target.value })} style={{ ...box, flexShrink: 0 }} />
          {quote.items.map((item, i) => (
            <label key={item.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--ide-text2)' }}>
              <span style={{ minWidth: 0 }}>{item.name} · {item.price}</span>
              <input type="number" min={0} step={1} aria-label={'Quantity of ' + item.name} value={quote.count[i] || ''} onChange={e => setQuote({ ...quote, count: quote.count.map((n, j) => j === i ? Math.max(0, Math.floor(Number(e.target.value) || 0)) : n) })} style={{ ...box, width: 64, flexShrink: 0 }} />
            </label>
          ))}
          <button type="button" className="btn btn-primary" onClick={printQuote} style={{ ...style, flexShrink: 0, minHeight: 32 }}>Print the quotation</button>
        </div>
      )}
      {note && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{note}</div>}
    </>
  )
}
