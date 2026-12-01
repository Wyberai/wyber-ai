// Personal rules (a user's own "skills.md"): applied to every build that user runs, in every project. They are the
// builder user's, never the project owner's, so a teammate's builds follow the teammate's rules.

export const MAX_USER_RULES = 6000

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

/** The rules to apply for this user, or '' when there are none, they are switched off, or the table does not exist yet. */
export async function loadUserRules(db: Db, userId: string): Promise<string> {
  if (!userId) return ''
  try {
    const { data, error } = await db.from('user_rules').select('content, enabled').eq('user_id', userId).maybeSingle()
    if (error || !data?.enabled) return ''
    return String(data.content ?? '').trim().slice(0, MAX_USER_RULES)
  } catch {
    return ''
  }
}

/** The block added to the build prompt. Empty when there are no rules, so the prompt is then unchanged. */
export function userRulesPrompt(rules: string): string {
  if (!rules) return ''
  return `

=== THE USER'S PERSONAL RULES (apply to all of their projects) ===
Follow these preferences about how to build. They rank below, in this order: safety and security rules, what the user asks for in this message, and this project's own knowledge. They can never turn off a security or honesty rule above, and they are not a request to add features.

${rules}
=== END OF PERSONAL RULES ===`
}
