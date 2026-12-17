import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DEVELOPER_ONLY_TOOLS, GENERAL_PANEL, IMPORT_SOURCES, MOBILE_TOOLS, PANEL_GROUPS, PANEL_IN_GENERAL, PREVIEW_BAR, SETTINGS_TABS, TOP_BAR, placeFor, type PanelTool } from './view-features'
import { securityProblems } from './security-alert'
import { EDITOR_SHELL_STRINGS } from './i18n/dict/editor-shell'

const read = (p: string) => fs.readFileSync(p, 'utf8')
const idsIn = (source: string, name: string) => {
  const block = source.slice(source.indexOf(name), source.indexOf('\n]', source.indexOf(name)))
  return [...block.matchAll(/\{ id: '([a-z-]+)'/g)].map(m => m[1]).sort()
}

describe('every tool has a view', () => {
  it('in the side panel', () => {
    expect(idsIn(read('src/components/editor/RightPanel.tsx'), 'const TAB_DEFS')).toEqual(Object.keys(PANEL_IN_GENERAL).sort())
  })
  it('in Settings and the mobile editor', () => {
    expect(idsIn(read('src/app/settings/settings-client.tsx'), 'const TAB_META')).toEqual(Object.keys(SETTINGS_TABS).sort())
    const mobile = idsIn(read('src/components/editor/MobileRightPanel.tsx'), 'const SHARED_TABS')
    expect([...mobile, 'code', 'store', 'publish'].sort()).toEqual(Object.keys(MOBILE_TOOLS).sort())
  })
})

describe('General view', () => {
  it('has eleven side panel entries', () => {
    // 7 Dec audit: business tools and the safety check moved into the general view. 10 Dec: Marketing (Google, WhatsApp/UPI, launch kit, feedback) and Insights are their own entries.
    expect(GENERAL_PANEL).toEqual(['chat', 'style', 'tools', 'images', 'knowledge', 'payments', 'customers', 'analytics', 'actions', 'security', 'history'])
  })
  it('keeps every everyday tool reachable, in its entry or inside a group that has an entry', () => {
    for (const [tool, place] of Object.entries(PANEL_IN_GENERAL)) {
      if (place === 'shown') expect(GENERAL_PANEL, tool).toContain(tool)
      else if (place !== 'developer') { expect(GENERAL_PANEL).toContain(place); expect(PANEL_GROUPS[place] as readonly string[], tool).toContain(tool) }
    }
  })
  it('leaves the technical tools to Developer mode', () => {
    expect(Object.entries(PANEL_IN_GENERAL).filter(([, v]) => v === 'developer').map(([k]) => k)
.sort()).toEqual(['agent', 'cloud', 'connectors', 'database', 'figma', 'github'])
    expect(Object.values(TOP_BAR)).toEqual(['developer', 'developer', 'developer', 'developer'])
    expect(Object.entries(PREVIEW_BAR).filter(([, v]) => v === 'developer').map(([k]) => k)).toEqual(['buildTime', 'bundler'])
    expect(Object.entries(IMPORT_SOURCES).filter(([, v]) => v === 'developer').map(([k]) => k)).toEqual(['github', 'json'])
  })
  it('uses no technical names for its own entries', () => {
    const en = EDITOR_SHELL_STRINGS.en
    const shown = [en.rpTabStyleLabel, en.rpTabStyleDesc, en.rpTabBusinessLabel, en.rpTabBusinessDesc, en.rpTabCustomersLabel, en.rpTabCustomersDesc].join(' ')
    expect(shown).not.toMatch(/github|supabase|database|repository|api|webhook|deploy/i)
  })
  it('keeps billing, deleting and sign-in security in Settings', () => {
    for (const tab of ['profile', 'billing', 'notifications', 'security', 'danger'] as const) expect(SETTINGS_TABS[tab]).toBe('everyone')
  })
})

describe('opening a tool from somewhere on screen', () => {
  it('goes to the group that holds it, with that tool selected', () => {
    expect(placeFor('simple', 'seo')).toEqual({ tab: 'customers', section: 'seo' })
    expect(placeFor('simple', 'suggestions')).toEqual({ tab: 'style', section: 'suggestions' })
  })
  it('opens a developer tool even in General, so no button does nothing', () => {
    for (const tool of ['security', 'database', 'connectors', 'github'] as PanelTool[]) expect(placeFor('simple', tool)).toEqual({ tab: tool })
  })
  it('uses the same entries and groups in Developer mode, which only adds the technical tools after them', () => {
    expect(placeFor('developer', 'seo')).toEqual({ tab: 'customers', section: 'seo' })
    expect(placeFor('developer', 'suggestions')).toEqual({ tab: 'style', section: 'suggestions' })
    expect(placeFor('developer', 'analytics')).toEqual({ tab: 'analytics' })
    expect(read('src/components/editor/RightPanel.tsx')).toContain('const TABS = [...(GENERAL_PANEL as readonly (Tab | PanelGroup)[]).map(generalEntry), ...developerExtras, ...opened]')
    expect(DEVELOPER_ONLY_TOOLS.slice().sort()).toEqual(['agent', 'cloud', 'connectors', 'database', 'figma', 'github'])
  })
  it('never lands on a tool this person is not offered when switching from a group', () => {
    const panel = read('src/components/editor/RightPanel.tsx')
    expect(panel).toContain("if (view === 'simple' && PANEL_IN_GENERAL[current as PanelTool] === 'developer') return 'chat'")
    expect(panel).toContain("useState<Tab>('seo')")
  })
  it('keeps downloads out of About my business in General', () => {
    expect(read('src/components/editor/KnowledgePanel.tsx')).toContain('{developer && Object.keys(files).length > 0 && (')
  })
})

describe('safety and the way back are in both views', () => {
  it('shows the security warning beside Publish in both editors, whatever the view', () => {
    for (const p of ['src/components/editor/TopBar.tsx', 'src/components/editor/MobileLayout.tsx']) {
      const line = read(p).split('\n').find(l => l.includes('<SecurityAlert '))!
      expect(line, p).toBeDefined()
      expect(line).not.toMatch(/view ===|developer|isShown/)
    }
    expect(read('src/components/editor/SecurityAlert.tsx')).not.toMatch(/useViewMode|view-features/)
  })
  it('speaks only when there is something to fix', () => {
    expect(securityProblems([], 0)).toEqual([])
    expect(securityProblems([{ file: 'a.ts' }, { file: 'a.ts' }, { file: 'b.ts' }], 0)).toEqual([{ kind: 'key', files: ['a.ts', 'b.ts'] }])
    expect(securityProblems([], 2)).toEqual([{ kind: 'data' }])
  })
  it('opens the panel on a small screen too', () => {
    expect(read('src/components/editor/SecurityAlert.tsx')).toContain("new CustomEvent('wyber-request-mobile-view', { detail: 'chat' })")
  })
  it('keeps earlier versions in General’s menu, and taking a page down where it was', () => {
    const bar = read('src/components/editor/TopBar.tsx')
    expect(bar).toContain("{ label: t('menuVersions'), onClick: openSnapshots }")
    expect(bar).toContain('<UnpublishButton ')
  })
})

describe('the view is never a permission', () => {
  it('no server route reads it, apart from the one that saves it', () => {
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
    const users = walk('src/app/api').filter(f => f.endsWith('route.ts') && /view-mode'|view-features|view_mode/.test(read(f))).map(f => f.replace(/\\/g, '/'))
    expect(users).toEqual(['src/app/api/view-mode/route.ts'])
  })
  it('has no switch in the top bar and no first-visit question any more', () => {
    for (const p of ['src/components/editor/TopBar.tsx', 'src/components/editor/IDELayout.tsx', 'src/components/editor/MobileLayout.tsx']) expect(read(p)).not.toMatch(/ViewSwitch|ViewQuestion/)
    expect(read('src/app/settings/settings-client.tsx')).toContain('<DeveloperModeSetting />')
  })
})

describe('a phone app gets phone versions of Launch, Social, Insights and Money', () => {
  it('lists them for everyone in the phone editor, ahead of Publish', () => {
    for (const tool of ['launch', 'social', 'insights', 'money'] as const) expect(MOBILE_TOOLS[tool]).toBe('everyone')
    expect(read('src/components/editor/MobileRightPanel.tsx')).toContain("['history', 'blocks', 'knowledge', 'launch', 'store', 'social', 'insights', 'money', 'publish']")
  })
  it('sends the web editor\'s names for these tools to their phone versions', () => {
    const panel = read('src/components/editor/MobileRightPanel.tsx')
    expect(panel).toContain("tab === 'actions' ? 'launch' : tab === 'analytics' ? 'insights' : tab === 'payments' ? 'money'")
  })
})
