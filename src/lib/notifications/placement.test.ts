import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

const read = (p: string) => fs.readFileSync(p, 'utf8')

describe('the bell is where the work happens', () => {
  it('is in the dashboard and in both editors', () => {
    for (const p of ['src/components/dashboard/DashboardClient.tsx', 'src/components/editor/TopBar.tsx', 'src/components/editor/MobileLayout.tsx']) expect(read(p), p).toContain('<NotificationBell />')
  })
  it('draws every kind from the catalog, so none is saved and then never shown', () => {
    const bell = read('src/components/shared/NotificationBell.tsx')
    expect(bell).toContain('describeNotice(')
    expect(bell).not.toContain("n.type === 'scheduled_agent_skipped'")
  })
  it('lets a notice open the panel it is about, in both editors', () => {
    for (const p of ['src/components/editor/RightPanel.tsx', 'src/components/editor/MobileRightPanel.tsx']) expect(read(p), p).toContain("get('open')")
  })
  it('rings for payments, subscriptions and enquiries where they happen', () => {
    expect(read('src/lib/app-functions/store.ts')).toContain('announceOrder(')
    expect(read('src/lib/app-functions/sub-store.ts')).toContain('announceSubscription(')
    expect(read('src/app/api/app-forms/route.ts')).toContain('announceEnquiry(')
  })
  it('honours what the person switched off, for the bell and for push', () => {
    expect(read('src/lib/push.ts')).toContain('isMuted(')
  })
})

describe('social and reports never connect to the person\'s accounts', () => {
  it('no sign-in, no network API calls, from the social panel or the report reader', () => {
    for (const p of ['src/components/editor/SocialPanel.tsx', 'src/components/editor/ReportAnalyzer.tsx', 'src/components/editor/SeoGuide.tsx']) {
      const src = read(p)
      expect(src, p).not.toMatch(/api\.linkedin\.com|graph\.facebook\.com|api\.twitter\.com|api\.x\.com|oauth\.reddit|accounts\.google\.com/i)
    }
  })
})

describe('the bell can be seen and read', () => {
  const bell = read('src/components/shared/NotificationBell.tsx')
  it('opens over the whole page, not inside the bar that holds it (a bar that clips would hide it)', () => {
    expect(bell).toContain('createPortal(')
    expect(bell).toContain("position: 'fixed'")
    expect(bell).not.toContain("position: 'absolute', top: 'calc(100% + 8px)'")
  })
  it('counts only recent unread notices, and opening it counts as seeing them', () => {
    expect(bell).toContain('unreadCount(notifications)')
    expect(bell).toContain('void markAllRead()')
  })
  it('closes on Escape and on a click outside', () => {
    expect(bell).toContain("e.key === 'Escape'")
    expect(bell).toContain('panel.current?.contains(t)')
  })
})
