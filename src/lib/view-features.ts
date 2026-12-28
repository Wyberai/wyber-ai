// THE list of what each view shows (plan: "General and Developer views"). Every tool is named here once. Each map is
// typed by the ids it covers, so a new tool that is not given a view stops the type check.
//
// This is about what is on screen. It is never a permission: the server decides who may do what.

import type { ViewMode } from './view-mode'

export type Audience = 'everyone' | 'developer'

export const isShown = (audience: Audience, view: ViewMode) => audience === 'everyone' || view === 'developer'

// ── The web editor's side panel ──────────────────────────────────────────────

/** Two General entries that each hold several tools. */
export const PANEL_GROUPS = {
  style: ['themes', 'blocks', 'suggestions'],
  customers: ['grow', 'seo', 'store', 'social', 'feedback'],
} as const
export type PanelGroup = keyof typeof PANEL_GROUPS

export type PanelTool =
  | 'chat' | 'agent' | 'figma' | 'knowledge' | 'database' | 'security' | 'actions' | 'themes' | 'blocks' | 'tools' | 'suggestions' | 'images' | 'connectors'
  | 'payments' | 'grow' | 'seo' | 'social' | 'store' | 'analytics' | 'feedback' | 'history' | 'github' | 'cloud'

/** What General does with each tool: shows it as it is, holds it inside a group, or leaves it to Developer mode. */
export const PANEL_IN_GENERAL: Record<PanelTool, 'shown' | PanelGroup | 'developer'> = {
  chat: 'shown', tools: 'shown', security: 'shown', images: 'shown', knowledge: 'shown', payments: 'shown', history: 'shown', analytics: 'shown', actions: 'shown',
  themes: 'style', blocks: 'style', suggestions: 'style',
  grow: 'customers', seo: 'customers', social: 'customers', store: 'customers', feedback: 'customers',
  agent: 'developer', figma: 'developer', database: 'developer', connectors: 'developer', github: 'developer', cloud: 'developer',
}

export const GENERAL_PANEL: readonly (PanelTool | PanelGroup)[] = ['chat', 'style', 'tools', 'images', 'knowledge', 'payments', 'customers', 'analytics', 'actions', 'security', 'history']

/** The tools only Developer mode adds, after the entries both views share. */
export const DEVELOPER_ONLY_TOOLS = (Object.keys(PANEL_IN_GENERAL) as PanelTool[]).filter(t => PANEL_IN_GENERAL[t] === 'developer')

export const isPanelGroup = (id: string): id is PanelGroup => Object.prototype.hasOwnProperty.call(PANEL_GROUPS, id)

/**
 * Where a tool is found. Both views use the same entries and groups (Developer mode only adds the technical tools after them).
 * Something on screen may point at a developer tool while the person is in General (a security warning, a "connect" button):
 * the tool opens, so that no button ever does nothing.
 */
export function placeFor(_view: ViewMode, tool: PanelTool | PanelGroup): { tab: PanelTool | PanelGroup; section?: PanelTool } {
  if (isPanelGroup(tool)) return { tab: tool }
  const place = PANEL_IN_GENERAL[tool]
  return place === 'shown' || place === 'developer' ? { tab: tool } : { tab: place, section: tool }
}

// ── The rest of the editor ───────────────────────────────────────────────────

export const TOP_BAR: Record<'code' | 'download' | 'github' | 'supabase', Audience> = {
  code: 'developer', download: 'developer', github: 'developer', supabase: 'developer',
}

export const PREVIEW_BAR: Record<'clickToChange' | 'refresh' | 'newTab' | 'screenSize' | 'buildTime' | 'bundler', Audience> = {
  clickToChange: 'everyone', refresh: 'everyone', newTab: 'everyone', screenSize: 'everyone', buildTime: 'developer', bundler: 'developer',
}

export type MobileTool = 'database' | 'cloud' | 'github' | 'security' | 'knowledge' | 'history' | 'blocks' | 'code' | 'store' | 'publish' | 'launch' | 'social' | 'insights' | 'money'
export const MOBILE_TOOLS: Record<MobileTool, Audience> = {
  history: 'everyone', blocks: 'everyone', knowledge: 'everyone', store: 'everyone', publish: 'everyone', launch: 'everyone', social: 'everyone', insights: 'everyone', money: 'everyone',
  code: 'developer', github: 'developer', database: 'developer', cloud: 'developer', security: 'developer',
}

// ── Settings and importing ───────────────────────────────────────────────────

export type SettingsTab = 'profile' | 'memory' | 'billing' | 'models' | 'api-keys' | 'secrets' | 'integrations' | 'github' | 'notifications' | 'security' | 'danger'
export const SETTINGS_TABS: Record<SettingsTab, Audience> = {
  profile: 'everyone', memory: 'everyone', billing: 'everyone', notifications: 'everyone', security: 'everyone', danger: 'everyone',
  models: 'developer', 'api-keys': 'developer', secrets: 'developer', integrations: 'developer', github: 'developer',
}

export const IMPORT_SOURCES: Record<'zip' | 'folder' | 'github' | 'json', Audience> = {
  zip: 'everyone', folder: 'everyone', github: 'developer', json: 'developer',
}
