import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { appFunctionsEnabled } from '@/lib/app-functions/flag'
import { invoiceHtml, validInvoiceKey, type InvoiceData } from '@/lib/app-functions/invoice'

// The invoice behind the link in a buyer's receipt. The link is signed for one order.
export const dynamic = 'force-dynamic'

const HEAD = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" }
const missing = () => new Response('<!doctype html><title>Invoice</title><p>This invoice is not available.</p>', { status: 404, headers: HEAD })

export async function GET(req: NextRequest) {
  const order = req.nextUrl.searchParams.get('o') ?? ''
  if (!appFunctionsEnabled() || !validInvoiceKey(order, req.nextUrl.searchParams.get('t') ?? '')) return missing()
  const { data } = await (await createAdminClient()).from('app_invoices').select('number, data').eq('order_id', order).maybeSingle()
  return data ? new Response(invoiceHtml(data.number as number, data.data as InvoiceData), { headers: HEAD }) : missing()
}
