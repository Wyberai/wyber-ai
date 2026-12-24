import { NextRequest, NextResponse } from 'next/server'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { downloadFiles, ENGINE, findApp, fullApp } from '@/lib/app-store/compose'
import { supabaseLedger } from '@/lib/app-store/ledger'

export const runtime = 'nodejs'

// GET /api/app-store/download?slug=…  — only for someone who paid for "Use this".
export async function GET(req: NextRequest) {
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })

  const app = findApp(req.nextUrl.searchParams.get('slug') || '')
  if (!app || !ENGINE[app.kind]) return NextResponse.json({ error: 'Unknown app' }, { status: 404 })

  const admin = await createAdminClient()
  const paid = await supabaseLedger(admin).find(user.id, app.slug, 'use')
  if (paid?.status !== 'done') return NextResponse.json({ error: 'Not purchased' }, { status: 402 })

  // Full apps carry their own files; the others are wrapped round a built engine.
  const bundle = fullApp(app.slug) ? '' : await readFile(join(process.cwd(), 'public', 'app-previews', `engine-${app.kind}.js`), 'utf8')
  const zip = new JSZip()
  for (const [path, content] of Object.entries(downloadFiles(app, bundle))) zip.file(path, content)
  // The Windows runtime goes in the folder so nothing has to be installed. The
  // server can only supply it from a Windows host or a path it is given.
  const runtime = process.env.APP_STORE_NODE_EXE || (process.platform === 'win32' ? process.execPath : '')
  if (runtime) zip.file('node.exe', await readFile(/* turbopackIgnore: true */ runtime))

  const data = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 4 } })
  return new NextResponse(data as BodyInit, {
    headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${app.slug}.zip"`, 'cache-control': 'private, no-store' },
  })
}
