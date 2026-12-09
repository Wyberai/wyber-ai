import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { isBlockedTarget } from '@/lib/websites/safe-fetch'
import { GENERATED_IMAGES_BUCKET } from '@/lib/generate-image-persist'
import { parseWxr, type WpSite } from '@/lib/wordpress/read'
import { copyPictures, readLiveSite } from '@/lib/wordpress/fetch'
import { picturesIn, withPictureAddresses, wordPressProject } from '@/lib/wordpress/to-project'

// Brings a WordPress site in as a new website project: words and pictures, in a new design. No AI is used, so it is free.
// Nothing is created until the person has seen what was found (confirm).
export const maxDuration = 120

const MAX_FILE = 4 * 1024 * 1024

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await rateLimitDb(`import-wordpress:${user.id}`, 20, 3_600_000)).allowed) return NextResponse.json({ error: 'Too many imports for now. Try again later.' }, { status: 429 })

  let site: WpSite
  let name = ''
  let confirmed = false
  try {
    if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
      const form = await req.formData()
      const file = form.get('file') as File | null
      if (!file) return NextResponse.json({ error: 'Choose the export file first.' }, { status: 400 })
      if (file.size > MAX_FILE) return NextResponse.json({ error: 'That export file is over 4 MB. Export pages and posts separately.' }, { status: 400 })
      name = String(form.get('name') ?? '')
      confirmed = form.get('confirm') === 'true'
      site = parseWxr(await file.text())
    } else {
      const body = await req.json().catch(() => ({})) as { url?: string; name?: string; confirm?: boolean }
      const url = String(body.url ?? '').trim()
      if (!url) return NextResponse.json({ error: 'Enter the address of the WordPress site.' }, { status: 400 })
      let host = ''
      try { host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname } catch { return NextResponse.json({ error: 'That address does not look right.' }, { status: 400 }) }
      if (isBlockedTarget(host)) return NextResponse.json({ error: 'That site cannot be imported.' }, { status: 400 })
      name = String(body.name ?? '')
      confirmed = body.confirm === true
      site = await readLiveSite(url)
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'That site could not be read.' }, { status: 422 })
  }

  if (isBlockedTarget('', site.name)) return NextResponse.json({ error: 'That site cannot be imported.' }, { status: 400 })
  if (!site.pages.length && !site.posts.length) return NextResponse.json({ error: 'No published pages or posts were found.' }, { status: 422 })
  const report = { name: site.name, pages: site.pages.map(p => p.title), posts: site.posts.length, pictures: picturesIn(site).length }
  if (!confirmed) return NextResponse.json({ needsConfirm: true, report })

  const admin = await createAdminClient()
  const projectName = (name || site.name || 'WordPress site').slice(0, 80)
  const { data: project, error } = await admin.from('projects')
    .insert({ user_id: user.id, name: projectName, framework: 'react-vite', files: wordPressProject(site), project_type: 'website', is_public: false })
    .select('id, name').single()
  if (error || !project) return NextResponse.json({ error: 'The project could not be created.' }, { status: 500 })

  // Only now that the project exists. A picture that cannot be copied keeps its old address.
  try {
    const pictures = await copyPictures(picturesIn(site))
    if (pictures.length) {
      await admin.storage.createBucket(GENERATED_IMAGES_BUCKET, { public: true }).catch(() => {})
      const bucket = admin.storage.from(GENERATED_IMAGES_BUCKET)
      const moved: Record<string, string> = {}
      for (const picture of pictures) {
        const path = `${project.id}/${picture.name}`
        const { error: failed } = await bucket.upload(path, picture.bytes, { contentType: picture.type, upsert: true })
        if (!failed) moved[picture.from] = bucket.getPublicUrl(path).data.publicUrl
      }
      if (Object.keys(moved).length) await admin.from('projects').update({ files: wordPressProject(withPictureAddresses(site, moved)) }).eq('id', project.id)
    }
  } catch (e) {
    console.error('[import-wordpress] pictures failed:', e)
  }

  return NextResponse.json({ project, project_type: 'website', report })
}
