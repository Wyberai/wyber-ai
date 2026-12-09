// "Add team, CRM and client portal": writes the screens and the database script into the project. No AI, so the same files every time.
// When it cannot be done safely it throws, which means nothing is written and nothing is charged.
import { teamKitFiles } from '../team-kit/screens'
import { finish, type ActionContext, type ActionResult } from './types'

export function teamCrm(ctx: ActionContext): ActionResult {
  const r = teamKitFiles(ctx.files, ctx.name)
  if (!r.ok) throw new Error(r.reason)
  const extra = ['## What to do next', '', 'Add the files, then follow docs/TEAM-AND-CLIENTS.md: run the database script, keep "Confirm email" on, publish, and make yourself the owner.'].join('\n')
  return finish('team-crm', 'Team, CRM and client portal', `${Object.keys(r.written).length} files are ready to add. Your own screens are not changed; the new pages open at #/team and #/portal.`, [], [
    'Staff see clients, deals and notes. Only an owner adds staff or deletes records',
    'A client sees only their own page, after confirming their email',
    'Visitors who are not signed in can read nothing',
  ], [
    'Your live database: the rules apply only after you run the script',
    'Whether "Confirm email" is on in your Supabase project',
  ], { score: false, extra, files: r.written })
}
