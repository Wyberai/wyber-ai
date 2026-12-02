// Names the model invents for a brand when the request gives none. Left alone it repeats itself: every gym request came back as
// "IronLedger", and a bookkeeping request as "LedgerLane", so two owners would ship the same name. This gives each fresh build its own
// starting letter and a short list of names to avoid. A name the owner gave always wins.

const LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWY'.split('')

export const OVERUSED_NAMES = ['IronLedger', 'LedgerLane', 'Forge', 'Nimbus', 'Aurora', 'Zenith', 'Apex', 'Lumina']

export function namingNote(random: () => number = Math.random): string {
  const letter = LETTERS[Math.floor(random() * LETTERS.length)]
  return (
    `\n\n━━━ BRAND NAME (fresh build) ━━━\n` +
    `If the request names no business or product, invent a name for it that starts with the letter "${letter}" and fits what it does. ` +
    `Do not use these stock names: ${OVERUSED_NAMES.join(', ')}. Avoid "Ledger" and "Forge" in invented names. ` +
    `A business or product name the owner gave always wins.`
  )
}
