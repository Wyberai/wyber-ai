import { NextRequest, NextResponse } from 'next/server'
import { ownerDb } from '@/lib/exit-package/access'

// The rows of the owner's database, a page at a time, so a big business can be copied without one huge response.
// Without ?table=: the tables with their row counts. With ?table=&offset=: up to PAGE rows of that table.
export const maxDuration = 60
const PAGE = 1000

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const got = await ownerDb(q.get('projectId') ?? '')
  if ('response' in got) return got.response
  const { db } = got
  try {
    const tables = await db.tables()
    const table = q.get('table')
    if (!table) {
      const list = []
      for (const name of tables) list.push({ name, rows: await db.count(name) })
      return NextResponse.json({ tables: list }, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (!tables.includes(table)) return NextResponse.json({ error: 'No such table' }, { status: 404 })
    const offset = Math.max(0, Number(q.get('offset')) || 0)
    return NextResponse.json({ rows: await db.page(table, offset, PAGE), next: offset + PAGE }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[export-data]', e)
    return NextResponse.json({ error: 'Your database could not be read. Check that it is not paused, then try again.' }, { status: 502 })
  }
}
