// Every plugin listed beside the chat must lead somewhere that exists and does what its label says.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { businessPlugins, pluginCount } from './business-plugins'
import { KITS } from './connector-kits'
import { SERVICES } from './integrations/catalog'
import { DESTINATIONS } from './app-connect/destinations'
import { PANEL_IN_GENERAL, MOBILE_TOOLS } from './view-features'

const web = businessPlugins(false).flatMap(g => g.plugins)
const phone = businessPlugins(true).flatMap(g => g.plugins)

describe('business plugins beside the chat', () => {
  it('opens a real screen or asks the chat, never neither', () => {
    for (const p of [...web, ...phone]) expect([p.open, p.ask, p.connect].filter(Boolean), p.name).toHaveLength(1)
    for (const p of web) if (p.open) expect(Object.keys(PANEL_IN_GENERAL), p.name).toContain(p.open)
    for (const p of phone) if (p.open) expect(Object.keys(MOBILE_TOOLS), p.name).toContain(p.open)
  })
  it('only calls something one click or key-based when that connection exists', () => {
    for (const p of web) {
      if (p.kit) expect(KITS.map(k => k.id), p.name).toContain(p.kit)
      if (p.service) expect(SERVICES.map(s => s.id), p.name).toContain(p.service)
      if (p.how === 'One click') expect(p.kit, p.name).toBeTruthy()
      if (p.open === 'connectors') expect(p.service, p.name).toBeTruthy()
      if (p.connect) expect(DESTINATIONS.map(d => d.id), p.name).toContain(p.connect)
    }
  })
  it('is in the chat for both views, behind its own error boundary', () => {
    const chat = readFileSync('src/components/editor/ChatPanel.tsx', 'utf8')
    expect(chat).toMatch(/<AgentFeedBoundary>\s*<PluginTray /)
    expect(readFileSync('src/components/editor/PluginTray.tsx', 'utf8')).not.toContain('useViewMode')
    expect(pluginCount(false)).toBeGreaterThanOrEqual(20)
  })
})
