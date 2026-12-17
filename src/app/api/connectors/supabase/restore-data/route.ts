import { NextRequest, NextResponse } from 'next/server'
import { ownerDb } from '@/lib/exit-package/access'
import { planRestore, insertBatch, BATCH } from '@/lib/exit-package/restore'

// Puts a package's rows back into the owner's own database. Insert-only: a table that already has rows is never touched.
// action 'plan': which tables are ready and in what order. action 'insert': one batch of one table.
export const maxDuration = 60

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { projectId?: string; action?: string; tables?: { table: string; rows: number }[]; table?: string; rows?: Record<string, unknown>[]; first?: boolean }
  const got = await ownerDb(String(body.projectId ?? ''))
  if ('response' in got) return got.response
  const { db } = got
  try {
    if (body.action === 'plan') {
      const wanted = (body.tables ?? []).filter(t => t && typeof t.table === 'string').slice(0, 200).map(t => ({ table: t.table, rows: Number(t.rows) || 0 }))
      return NextResponse.json({ plan: await planRestore(db, wanted) })
    }
    if (body.action === 'insert') {
      if (typeof body.table !== 'string' || !Array.isArray(body.rows) || body.rows.length > BATCH) return NextResponse.json({ error: 'A table name and up to 500 rows are needed.' }, { status: 400 })
      return NextResponse.json(await insertBatch(db, body.table, body.rows, body.first === true))
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    console.error('[restore-data]', e)
    return NextResponse.json({ error: 'Your database could not be reached. Check that it is not paused, then try again.' }, { status: 502 })
  }
}
