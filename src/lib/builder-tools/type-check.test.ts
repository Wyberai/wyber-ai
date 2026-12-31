import { describe, expect, it } from 'vitest'
import { typeFaults } from './type-check'
import { sanitizeFiles } from '@/lib/sanitize-files'

describe('type check for the builder', () => {
  it('finds a misspelled name, a missing export and an unknown property', async () => {
    const faults = await typeFaults({
      'src/data.ts': 'export const prices = [{ name: "Cut", amount: 5 }]',
      'src/App.tsx': [
        'import { useState } from "react"',
        'import { prices, menu } from "./data"',
        'export default function App() {',
        '  const [n] = useState(0)',
        '  return <div>{prices[0].cost}{totl}{n}{menu}</div>',
        '}',
      ].join('\n'),
    })
    const all = faults.map(f => f.message).join('\n')
    expect(all).toContain("'menu'")
    expect(all).toContain("'cost'")
    expect(all).toContain("'totl'")
    expect(faults.every(f => f.path === 'src/App.tsx')).toBe(true)
  }, 60_000)

  it('leaves a working app alone, including what comes from packages and the browser', async () => {
    const faults = await typeFaults({
      'src/lib/money.ts': 'export const money = (n: number) => n.toFixed(2)',
      'src/App.tsx': [
        'import { useState, useEffect } from "react"',
        'import { motion } from "framer-motion"',
        'import { money } from "@/lib/money"',
        'import "./index.css"',
        'export default function App() {',
        '  const [items, setItems] = useState<string[]>([])',
        '  useEffect(() => { window.myThing = 1; setItems(JSON.parse(localStorage.getItem("a") || "[]")) }, [])',
        '  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => console.log(e.target.value, import.meta.env)',
        '  return <motion.div><input onChange={onChange} />{items.map(i => <b key={i}>{i}</b>)}{money(3)}</motion.div>',
        '}',
      ].join('\n'),
      'src/index.css': 'body{}',
    })
    expect(faults).toEqual([])
  }, 60_000)
})

describe('classes built on a package', () => {
  it('does not fault the error boundary the platform adds', async () => {
    const made = sanitizeFiles({ 'src/App.tsx': { content: 'export default function App() { return <div /> }\n' } })
    const map = Object.fromEntries(Object.entries(made).map(([k, v]) => [k, typeof v === 'string' ? v : (v as { content: string }).content]))
    expect(map['src/WyberErrorBoundary.tsx']).toContain('this.props.children')
    expect(await typeFaults(map)).toEqual([])
  })
})
