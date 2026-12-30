'use client'
// A price list to print and a Google ad sheet, both made in the browser from the words already in the app.
import { useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { adSheet, pricedItems, priceList } from '@/lib/app-facts'

export function printPage(html: string) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); setTimeout(() => frame.remove(), 60_000) }
  frame.srcdoc = html
  document.body.appendChild(frame)
}

export function BusinessDocs() {
  const [note, setNote] = useState('')
  const now = () => { const s = useEditorStore.getState(); return { name: s.project?.name ?? 'Project', files: s.files as Record<string, unknown> } }
  const prices = async () => {
    const { name, files } = now()
    const items = pricedItems(files)
    if (!items.length) { setNote('No items with a written price were found in your app.'); return }
    const { toPrintPage } = await import('@/lib/md-print')
    printPage(toPrintPage(priceList(name, items), `${name} price list`))
    setNote(`${items.length} items. Check them before sharing.`)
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
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={prices} style={style}>↓ Price list to print</button>
      <button type="button" className="btn btn-ghost" onClick={ads} style={style}>↓ Google ad text (spreadsheet)</button>
      {note && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{note}</div>}
    </>
  )
}
