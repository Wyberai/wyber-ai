import { describe, expect, it } from 'vitest'
import { agentHas, GITHUB_PANEL_NOTE, INTEGRATIONS_NOTE, PROJECT_SIGNIN } from './connection-notes'

describe('connection notes', () => {
  const conns = [{ toolkit: 'github', status: 'INITIATED' }, { toolkit: 'googlesheets', status: 'ACTIVE' }]
  it('counts only an active agent connection, whatever the case of the name', () => {
    expect(agentHas(conns, 'github')).toBe(false)
    expect(agentHas(conns, 'GoogleSheets')).toBe(true)
    expect(agentHas([...conns, { toolkit: 'GitHub', status: 'ACTIVE' }], 'github')).toBe(true)
    expect(agentHas(null, 'github')).toBe(false)
    expect(agentHas(undefined, 'github')).toBe(false)
  })
  it('explains the difference in plain words and points to where the project sign-in lives', () => {
    expect(INTEGRATIONS_NOTE).toMatch(/AI agents/)
    expect(GITHUB_PANEL_NOTE).toMatch(/separate/)
    expect(PROJECT_SIGNIN.github.where).toMatch(/Settings → GitHub/)
  })
})
