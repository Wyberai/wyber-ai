import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppDiagram } from './AppDiagram'

const table = (name: string, refs: string[] = []) => ({ table: name, columns: ['id'], locked: false, rules: [], refs })
const draw = (tables: ReturnType<typeof table>[]) => renderToStaticMarkup(createElement(AppDiagram, { tables, onPick: () => {} }))

describe('the app drawn as a diagram', () => {
  it('draws a box per table and a line to what it points at', () => {
    const svg = draw([table('customers'), table('orders', ['customers', 'elsewhere'])])
    expect(svg.match(/<rect /g)).toHaveLength(2)
    expect(svg.match(/<path /g)).toHaveLength(2) // one line and its arrowhead
  })

  it('draws nothing when no table points at another', () => {
    expect(draw([table('bookings')])).toBe('')
  })
})
