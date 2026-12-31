import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { OFFERED_TOOL_IDS, toolsNamed } from './tool-offer'

describe('toolsNamed', () => {
  it('finds a named tool and skips connected ones', () => {
    expect(toolsNamed('take payments with stripe? no, Stripe')).toEqual([{ id: 'stripe', name: 'Stripe' }])
    expect(toolsNamed('use supabase and twilio', ['supabase'])).toEqual([{ id: 'twilio', name: 'Twilio' }])
    expect(toolsNamed('supabase twilio mapbox')).toHaveLength(2)
  })

  it('ignores everyday words and parts of words', () => {
    expect(toolsNamed('a striped shirt shop where a clerk can resend a receipt, with the notion of a sentry tower')).toEqual([])
  })

  it('only offers tools the connectors panel has', () => {
    const panel = readFileSync('src/components/editor/ConnectorsPanel.tsx', 'utf8')
    for (const id of OFFERED_TOOL_IDS) expect(panel, id).toContain(`id: '${id}'`)
  })
})
