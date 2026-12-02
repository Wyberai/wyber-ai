// Notes added to the prompt of every fresh build.
//
// Names. The model repeats itself when it invents a brand name: every gym request came back as "IronLedger", and a bookkeeping request
// as "LedgerLane", so two owners would ship the same name. Each fresh build gets its own starting letter and a short list of names to
// avoid. A name the owner gave always wins. The same name must be used everywhere: one app was called "PadhaiDesk" in its header and
// "Vidya Register" in the closing message.
//
// Dates. The model writes a typed-in month for demo records ("March 2026" in a December build). It is told today's date and to compute
// every demo date from it in code.

const LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWY'.split('')

export const OVERUSED_NAMES = ['IronLedger', 'LedgerLane', 'Forge', 'Nimbus', 'Aurora', 'Zenith', 'Apex', 'Lumina']

export function namingNote(random: () => number = Math.random): string {
  const letter = LETTERS[Math.floor(random() * LETTERS.length)]
  return (
    `\n\n━━━ BRAND NAME (fresh build) ━━━\n` +
    `If the request names no business or product, invent a name for it that starts with the letter "${letter}" and fits what it does. ` +
    `Do not use these stock names: ${OVERUSED_NAMES.join(', ')}. Avoid "Ledger" and "Forge" in invented names. ` +
    `A business or product name the owner gave always wins. ` +
    `Use that ONE name, spelled the same, in the app header, the page title and your closing message; never name the app one thing in the code and another in the message.`
  )
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Today's date as a plain sentence, and the rule for demo dates. `now` is passed in so a test can fix it. */
export function todayNote(now: Date = new Date()): string {
  const day = `${now.getUTCDate()} ${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`
  return (
    `\n\n━━━ TODAY'S DATE (fresh build) ━━━\n` +
    `Today is ${day}. Any sample or demo record that has a date, month or year must be worked out in code from today's date (new Date(), minus a number of days), ` +
    `so it is always recent. Never type a month or year into sample data or into a heading such as "March 2026".`
  )
}
