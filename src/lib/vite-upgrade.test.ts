import { describe, it, expect, afterEach } from 'vitest'
import { majorOf, upgradeViteDeps, viteUpgradeOn, VITE_6, PLUGIN_REACT_FOR_VITE_6 } from './vite-upgrade'
import { sanitizeFiles } from './sanitize-files'

const before = process.env.VITE_UPGRADE
afterEach(() => { if (before === undefined) delete process.env.VITE_UPGRADE; else process.env.VITE_UPGRADE = before })

describe('reading a version range', () => {
  it.each([['^5.4.21', 5], ['~5.3.1', 5], ['>=6', 6], ['7.3.7', 7], ['^10.0.0', 10], ['latest', null], ['', null], [undefined, null]])('%s -> %s', (r, m) => expect(majorOf(r)).toBe(m))
})

describe('moving apps from Vite 5 to Vite 6', () => {
  it('does nothing unless switched on', () => {
    const dev = { vite: '^5.4.21', '@vitejs/plugin-react': '^4.3.1' }
    expect(upgradeViteDeps(dev, false)).toBe(dev)
    delete process.env.VITE_UPGRADE
    expect(viteUpgradeOn()).toBe(false)
    process.env.VITE_UPGRADE = 'true'
    expect(viteUpgradeOn()).toBe(false)
    process.env.VITE_UPGRADE = 'on'
    expect(viteUpgradeOn()).toBe(true)
  })
  it('raises Vite 5 and an older React plugin, and leaves everything else alone', () => {
    const dev = { vite: '^5.4.21', '@vitejs/plugin-react': '^4.3.1', tailwindcss: '^3.4.4', typescript: '^5.5.0' }
    expect(upgradeViteDeps(dev, true)).toEqual({ vite: VITE_6, '@vitejs/plugin-react': PLUGIN_REACT_FOR_VITE_6, tailwindcss: '^3.4.4', typescript: '^5.5.0' })
    expect(dev.vite).toBe('^5.4.21') // the input is not changed
  })
  it('a project already on Vite 6 or 7, or with an unreadable version, is left as it is', () => {
    for (const vite of ['^6.0.0', '^7.3.7', '^8.0.0', 'latest', '']) {
      const dev = { vite, '@vitejs/plugin-react': '^4.3.1' }
      expect(upgradeViteDeps(dev, true)).toBe(dev)
    }
  })
  it('a newer React plugin is not lowered', () => {
    expect(upgradeViteDeps({ vite: '^5.3.1', '@vitejs/plugin-react': '^5.0.0' }, true)['@vitejs/plugin-react']).toBe('^5.0.0')
  })
})

describe('in the files sent to the builder', () => {
  const app = { 'src/App.tsx': { content: 'export default function App(){return <div>hi</div>}' } }
  const pkgOf = (files: Record<string, unknown>) => JSON.parse(((files['package.json'] as { content?: string })?.content ?? files['package.json']) as string)
  it('stay on Vite 5 by default, exactly as today', () => {
    delete process.env.VITE_UPGRADE
    expect(pkgOf(sanitizeFiles(app as never) as Record<string, unknown>).devDependencies.vite).toBe('^5.4.21')
  })
  it('ask for Vite 6 when switched on, for new projects and for a project that pinned Vite 5 itself', () => {
    process.env.VITE_UPGRADE = 'on'
    expect(pkgOf(sanitizeFiles(app as never) as Record<string, unknown>).devDependencies).toMatchObject({ vite: VITE_6, '@vitejs/plugin-react': PLUGIN_REACT_FOR_VITE_6 })
    const pinned = { ...app, 'package.json': { content: JSON.stringify({ devDependencies: { vite: '^5.4.10', '@vitejs/plugin-react': '^4.3.3' } }) } }
    expect(pkgOf(sanitizeFiles(pinned as never) as Record<string, unknown>).devDependencies).toMatchObject({ vite: VITE_6, '@vitejs/plugin-react': PLUGIN_REACT_FOR_VITE_6 })
  })
})
