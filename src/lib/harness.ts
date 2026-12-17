// A person's standing checks: switches set once on their account that apply to every app they build. Free, and they never spend credits or change code.
// (Rules and skills say HOW to build; these say what must be true afterwards.) Kept in the account's own settings, so no table is needed.
import { dataReadiness } from './dev-actions/data-ready'
import type { ProjectFiles } from './dev-actions/types'

export const HARNESS_KEY = 'harness'
export interface Harness {
  /** Run each change in a test browser and say how it went. */
  testAfterBuild: boolean
  /** Refuse to publish when records would be open to strangers or the sign-in is fake. */
  blockUnsafe: boolean
  /** Refuse to publish when the app does not build or breaks in a test browser. */
  blockBroken: boolean
}
export const DEFAULT_HARNESS: Harness = { testAfterBuild: true, blockUnsafe: false, blockBroken: false }

export function readHarness(metadata: unknown): Harness {
  const saved = ((metadata as Record<string, unknown> | null | undefined)?.[HARNESS_KEY] ?? {}) as Partial<Record<keyof Harness, unknown>>
  const pick = (k: keyof Harness) => (typeof saved[k] === 'boolean' ? (saved[k] as boolean) : DEFAULT_HARNESS[k])
  return { testAfterBuild: pick('testAfterBuild'), blockUnsafe: pick('blockUnsafe'), blockBroken: pick('blockBroken') }
}

const UNSAFE = new Set(['rls-off', 'policy-open', 'fake-login', 'role-self-escalation', 'private-file-public-link'])

/** Why this app may not be published under "block unsafe": plain titles, or none. */
export function unsafeReasons(files: ProjectFiles): string[] {
  return dataReadiness({ name: '', files, publishedUrl: null }).findings.filter(f => UNSAFE.has(f.id)).map(f => f.title)
}

export const blockedMessage = (reasons: string[]) =>
  `Publish stopped by your standing checks: ${reasons.slice(0, 3).join('; ')}. Fix it, or switch the check off under About my business, My standing checks.`
