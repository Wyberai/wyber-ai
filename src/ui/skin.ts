/**
 * Which look the refreshed pages wear. To ship a new monthly look:
 *   1. add src/styles/skins/<name>.css (copy the previous skin, change what you want),
 *   2. add the name to SKINS and import the file in src/styles/refresh.css,
 *   3. preview with ?skin=<name> on any refreshed page,
 *   4. when happy, set ACTIVE_SKIN. Rolling back is setting it back.
 * Names are plain strings; the date prefix is only a convention so old skins sort in order.
 */
export const SKINS = ['2026-12', '2027-01-preview'] as const
export type Skin = (typeof SKINS)[number]
export const ACTIVE_SKIN: Skin = '2026-12'

export function isSkin(v: string | null | undefined): v is Skin {
  return !!v && (SKINS as readonly string[]).includes(v)
}
