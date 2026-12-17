// Vite 5 has no fixed version for 8 published advisories (all in the dev server: launch-editor and server.fs). The smallest fixed
// release is 6.4.4 or later, so apps can move to Vite 6. A real project (kit, sections, router, charts, icons, state) was installed
// and built with vite 6.4.6 and @vitejs/plugin-react 4.7.0 and built correctly, the same as with 5.4.21.
//
// It is a SWITCH, off by default, because the builder that publishes sites is an outside service that could not be tried from here.
//   VITE_UPGRADE=on  (server setting)  new package.json files ask for Vite 6, and an existing project pinned to Vite 5 is moved up.
// To check it: turn it on, publish one test project and open it. To undo: remove the setting and redeploy.
// Not touched here: react-router. Its remaining advisories need version 7, a change that reaches every built app, which needs its
// own testing.

export const VITE_6 = '^6.4.6'
export const PLUGIN_REACT_FOR_VITE_6 = '^4.7.0'

export const viteUpgradeOn = (raw: string | undefined = typeof process !== 'undefined' ? process.env.VITE_UPGRADE : undefined): boolean => raw === 'on'

/** The first number in a version range such as "^5.4.21", "~5.3.1", ">=5", "5.4.21" or "latest" (null when there is none). */
export function majorOf(range: unknown): number | null {
  const m = String(range ?? '').match(/(\d+)(?:\.\d+)?/)
  return m ? Number(m[1]) : null
}

/** Moves a devDependencies map from Vite 5 (or older) to Vite 6. Only touches vite and its React plugin, and only when switched on. */
export function upgradeViteDeps(dev: Record<string, string>, on: boolean = viteUpgradeOn()): Record<string, string> {
  if (!on) return dev
  const major = majorOf(dev.vite)
  if (major === null || major >= 6) return dev
  const next: Record<string, string> = { ...dev, vite: VITE_6 }
  const plugin = majorOf(dev['@vitejs/plugin-react'])
  // Plugin 4.7 is the first that lists Vite 6 and 7 as supported; any older 4.x or a missing entry is raised to it.
  if (plugin === null || plugin <= 4) next['@vitejs/plugin-react'] = PLUGIN_REACT_FOR_VITE_6
  return next
}
