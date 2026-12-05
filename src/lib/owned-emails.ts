// Personal addresses never go in this repository: it is public. They come from the environment instead.
//   OWNED_EMAILS       comma-separated. The founder's own and test addresses, which are never leads or customers.
//   ADMIN_PAGE_EMAILS  comma-separated. Extra addresses allowed into /admin and /admin/challenge, those two pages only
//                      (it is NOT the support-mode list in src/lib/admin.ts, which can edit any customer's project).
// Company-domain addresses stay in code: they are not personal.

type Env = Record<string, string | undefined>

const list = (name: string, env: Env): string[] => (env[name] ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)

/** Lower-cased personal addresses to treat as the team's own. Empty when OWNED_EMAILS is not set. */
export const ownedEmailsFromEnv = (env: Env = process.env): string[] => list('OWNED_EMAILS', env)

const COMPANY_ADMINS = ['hello@wyberai.com', 'sumit@reconsignal.com', 'admin@reconsignal.com']

/** Who may open the /admin overview and the challenge admin: the company addresses plus ADMIN_PAGE_EMAILS. All lower case. */
export const adminPageEmails = (env: Env = process.env): string[] => [...COMPANY_ADMINS, ...list('ADMIN_PAGE_EMAILS', env)]
