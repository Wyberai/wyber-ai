// Keeps the database schema a build writes inside the project, as supabase/schema.sql. Until now the SQL appeared in chat
// and was run once, so an export or a copy of the project had no tables in it, and nothing could rebuild the database.
// Each later change is appended under a dated comment, so the file replays from empty to the current shape.

export const SCHEMA_PATH = 'supabase/schema.sql'
const MAX_BYTES = 80_000

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

const HEADER = '-- Database schema for this app, written by WyberAi.\n-- The statements are meant to be safe to run more than once. Run them in your Supabase SQL editor.\n'

/** The new content of the schema file, or null when there is nothing to add (empty, already there, or too large). */
export function mergeSchemaFile(existing: string | undefined, incoming: string, today: string): string | null {
  const add = incoming.replace(/```[\w-]*/g, '').trim()
  if (!add) return null
  if (existing && norm(existing).includes(norm(add))) return null
  const next = existing && existing.trim()
    ? `${existing.trimEnd()}\n\n-- Added ${today}\n${add}\n`
    : `${HEADER}\n${add}\n`
  return next.length > MAX_BYTES ? null : next
}
