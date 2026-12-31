// Server code in the person's own app: functions the builder writes under supabase/functions/<name>/index.ts, which the
// owner installs into their own Supabase project, runs on a timer, or runs when a row is added. Nothing here installs
// anything by itself.
import { createHmac } from 'node:crypto'

export const serverFunctionsOn = () => process.env.NEXT_PUBLIC_SERVER_CODE === 'on' && (process.env.APP_FUNCTION_SECRET ?? '').length >= 16

export const FUNCTION_PROMPT = `

[SERVER FUNCTIONS] When the request needs code that must not run in the visitor's browser (a timed job, something that happens when a record is added, a call that needs a secret key), write it as supabase/functions/<name>/index.ts, where <name> is lowercase letters, numbers and hyphens. The file must define "async function handle(req: Request): Promise<Response>" and must NOT call Deno.serve: the platform adds that. Read secrets with Deno.env.get, never write one into the file. For "when a row is added" the request body is { table, record }. To send a text message use the owner's own Twilio account (secrets TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM): Twilio bills them directly. Then tell the person it has to be installed from the Supabase panel before it works, which secrets to add, and that texts to India need DLT registration.`

export interface AppFunction { name: string; source: string }

const PATH = /^supabase\/functions\/([a-z][a-z0-9-]{0,39})\/index\.ts$/
/** The names the platform's own payment functions use: an app's code must not replace them. */
const TAKEN = new Set(['create-payment', 'payment-webhook'])

export function appFunctions(files: Record<string, unknown>): AppFunction[] {
  const out: AppFunction[] = []
  for (const [path, value] of Object.entries(files ?? {})) {
    const name = PATH.exec(path)?.[1]
    const source = typeof value === 'string' ? value : (value as { content?: unknown } | null)?.content
    if (name && !TAKEN.has(name) && typeof source === 'string') out.push({ name, source })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** The key the database sends with timed and new-row calls. Derived, so there is nothing to store. */
export const callKey = (projectId: string) => createHmac('sha256', process.env.APP_FUNCTION_SECRET!).update(`call:${projectId}`).digest('hex')

/**
 * The code that is installed: the app's own function behind a check that the caller has the key. Only the database has it,
 * so a visitor cannot set off a timed job or fake a new row.
 */
export function installable(source: string): { code: string } | { error: string } {
  if (!/\bfunction\s+handle\s*\(/.test(source)) return { error: 'The file needs a function called handle. Ask the builder to fix it.' }
  if (/\bDeno\s*\.\s*serve\b/.test(source)) return { error: 'The file starts its own server. Ask the builder to remove Deno.serve.' }
  return { code: `${source}\n\nDeno.serve(async (req: Request) => {\n  if (req.headers.get('x-wyber-key') !== Deno.env.get('WYBER_CALL_KEY')) return new Response('Forbidden', { status: 403 })\n  return handle(req)\n})\n` }
}

const literal = (v: string) => `'${v.replace(/'/g, "''")}'`
const ident = (v: string) => `"${v.replace(/"/g, '""')}"`
const sqlName = (fn: string) => `wyber_${fn.replace(/-/g, '_')}`

export interface Target { url: string; anonKey: string; key: string }

const post = (t: Target, fn: string, body: string) =>
  `net.http_post(url := ${literal(`${t.url.replace(/\/$/, '')}/functions/v1/${fn}`)}, headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', ${literal(`Bearer ${t.anonKey}`)}, 'x-wyber-key', ${literal(t.key)}), body := ${body})`

export const EVERY = { hourly: '0 * * * *', daily: '0 3 * * *', weekly: '0 3 * * 1' } as const
export type Every = keyof typeof EVERY

/** Scheduling again under the same name replaces the earlier timer. */
export const scheduleSql = (t: Target, fn: string, every: Every) =>
  `create extension if not exists pg_cron;\ncreate extension if not exists pg_net;\nselect cron.schedule(${literal(sqlName(fn))}, ${literal(EVERY[every])}, ${literal(`select ${post(t, fn, "'{}'::jsonb")};`)});`

export const unscheduleSql = (fn: string) => `select cron.unschedule(jobid) from cron.job where jobname = ${literal(sqlName(fn))};`

/** Runs the function after each new row of one table: whichever table it watched before is let go. A failure to reach it never stops the row being saved: the call is queued. */
export const newRowSql = (t: Target, fn: string, table: string) => `create extension if not exists pg_net;
${stopNewRowSql(fn)}
create or replace function public.${sqlName(fn)}() returns trigger language plpgsql security definer set search_path = '' as $wyber$
begin
  perform ${post(t, fn, "jsonb_build_object('table', tg_table_name, 'record', to_jsonb(new))")};
  return new;
end $wyber$;
revoke execute on function public.${sqlName(fn)}() from public, anon, authenticated;
create trigger ${sqlName(fn)} after insert on public.${ident(table)} for each row execute function public.${sqlName(fn)}();`

export const stopNewRowSql = (fn: string) => `drop function if exists public.${sqlName(fn)}() cascade;`
