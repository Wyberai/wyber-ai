import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { ordersCsv, type CsvOrder } from '@/lib/app-functions/orders-csv'

// The owner downloads one project's orders as a CSV file. Owner only (not teammates): it holds buyers' addresses. Off with the payments gateway.
export async function GET(req: NextRequest) {
  if (!appFunctionsEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = req.nextUrl.searchParams.get('projectId') ?? ''
  const admin = await createAdminClient()
  const { data: project } = projectId ? await admin.from('projects').select('user_id').eq('id', projectId).maybeSingle() : { data: null }
  if (!project || project.user_id !== user.id) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const { data, error } = await admin.from('app_orders').select('id, created_at, paid_at, status, item_name, quantity, amount, currency, email, provider').eq('project_id', projectId).order('created_at', { ascending: false }).limit(10000)
  if (error) return NextResponse.json({ error: 'Could not read the orders.' }, { status: 500 })
  return new NextResponse(ordersCsv((data ?? []) as CsvOrder[]), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders.csv"', 'Cache-Control': 'no-store' },
  })
}
