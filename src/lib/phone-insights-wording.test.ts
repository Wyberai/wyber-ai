import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

describe('phone app wording points at places that exist', () => {
  it('does not send people to "Get customers" (renamed Marketing, and never where openings were counted)', () => {
    expect(fs.readFileSync('src/components/editor/CrashReportsCard.tsx', 'utf8')).not.toContain('Get customers')
    expect(fs.readFileSync('src/components/editor/CrashReportsCard.tsx', 'utf8')).toContain('App openings are counted in Insights.')
  })
  it('really shows the app openings in the phone Insights, so the sentence is true', () => {
    const panel = fs.readFileSync('src/components/editor/InsightsPanel.tsx', 'utf8')
    const phone = panel.slice(panel.indexOf("kind === 'mobile'"), panel.indexOf('return (\n    <div>', panel.indexOf("kind === 'mobile'")))
    expect(phone.replace(/\r\n/g, '\n')).toContain('<AnalyticsPanel projectId={projectId} />')
  })
})
