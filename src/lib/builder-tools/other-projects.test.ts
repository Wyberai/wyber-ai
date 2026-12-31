import { describe, expect, it } from 'vitest'
import { createOtherProjects, MAX_PROJECT_READS } from './other-projects'

const load = async () => [
  { name: 'Salon Site', files: { 'src/App.tsx': { content: 'const key = "sk_live_' + 'abcdefghijklmnopqrstuvwx1234"' }, '.env.local': 'SECRET=1' } },
  { name: 'Payroll', files: { 'src/App.tsx': 'private' } },
]

describe('reading another project', () => {
  it('opens only a project the message names', async () => {
    const read = createOtherProjects(load, 'Make the header like my Salon Site')
    expect((await read({ project: 'Payroll' })).isError).toBe(true)
    expect((await read({ project: 'Salon Site' })).content).toContain('src/App.tsx')
  })

  it('never lists env files and blanks keys', async () => {
    const read = createOtherProjects(load, 'like Salon Site')
    expect((await read({ project: 'Salon Site' })).content).not.toContain('.env')
    expect((await read({ project: 'Salon Site', path: '.env.local' })).isError).toBe(true)
    const file = (await read({ project: 'Salon Site', path: 'src/App.tsx' })).content
    expect(file).not.toContain('abcdefghijklmnopqrstuvwx1234')
  })

  it('stops after a few reads and says nothing is named when nothing is', async () => {
    expect((await createOtherProjects(load, 'make it blue')({ project: 'Salon Site' })).content).toContain('does not name')
    const read = createOtherProjects(load, 'like Salon Site')
    for (let i = 0; i < MAX_PROJECT_READS; i++) await read({ project: 'Salon Site' })
    expect((await read({ project: 'Salon Site' })).isError).toBe(true)
  })
})
