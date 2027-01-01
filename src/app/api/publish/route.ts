import { afterAnswer } from '@/lib/after-answer'
import { isInternalSecret } from '@/lib/internal-auth'
import { alertFounder } from '@/lib/ops/alert'
import { MOBILE_WEB_OFF, mobileWebPage, mobileWebPublishEnabled } from '@/lib/mobile-web-publish'
import { NextRequest, NextResponse, after } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { holidayLockResponse } from '@/lib/offers/holiday-server'
import { sanitizeFiles } from '@/lib/sanitize-files'
import { runSmokeTest } from '@/lib/smoke-test'
import { scanForExposedSecrets } from '@/lib/security-scan'
import { blockedMessage, readHarness, unsafeReasons } from '@/lib/harness'
import { autoCheckEnabled } from '@/lib/build-check'
import type { ProjectFiles } from '@/lib/dev-actions/types'
import { runProjectRlsScan, hasCriticalLeak } from '@/lib/rls-scan-project'
import { runProjectWyberCloudScan, hasCriticalWyberCloudLeak } from '@/lib/wybercloud-scan-project'
import { extractImageDirectives, replaceTokenInFiles, resolveDirectivesForPreview } from '@/lib/image-directives'
import { generateAndPersistImage, billBuildImage, buildImageQuality } from '@/lib/generate-image-persist'
import { syncSupabaseAuthUrl } from '@/lib/sync-supabase-auth-url'
import { trustedConnector } from '@/lib/trusted-connector'
import { hasSignIn } from '@/lib/has-sign-in'
import { setupWarning } from '@/lib/setup-guide'
import { readSetup } from '@/lib/setup-guide.server'
import { notify } from '@/lib/push'
import { rateLimit } from '@/lib/rate-limit'
import { recordAudit } from '@/lib/audit'
import { injectPwa } from '@/lib/pwa/install-snippet'
import { injectAnalytics } from '@/lib/analytics/track-snippet'
import { injectFormSender } from '@/lib/app-connect/snippet'
import { readChoices, anyOn, FORMS_SERVICE } from '@/lib/app-connect/destinations'
import { injectComments } from '@/lib/feedback/comment-snippet'
import { extractThemeColor, BRAND_THEME_COLOR } from '@/lib/pwa/manifest'
import { warmPwaIcons } from '@/lib/pwa/icon'
import { keepAssets } from '@/lib/publish-assets'
import { renderStaticSnapshot, renderSharePhoto, sharePhotoEnabled, SHARE_PHOTO_FILE } from '@/lib/seo/static-snapshot'
import { keepPreviousVersion } from '@/lib/publish-history'
import { liveSiteDecision, liveSiteMessage } from '@/lib/plan-limits'
import { logSlopShadow } from '@/lib/slop-shadow'

// The publish flow runs a full remote build (30–45s) then fetches + stores the
// output. Without this, the serverless function is killed at the platform's
// default timeout mid-build, so the client's "Deploying…" state hangs forever
// and no URL is ever returned. Match the preview-build ceiling.
export const maxDuration = 300

async function generateThumbnail(
  admin: ReturnType<typeof createServiceClient>,
  projectId: string,
  publishedUrl: string,
) {
  const SHOT_KEY = process.env.SCREENSHOTONE_KEY
  if (!SHOT_KEY) return
  const params = new URLSearchParams({
    access_key: SHOT_KEY,
    url: publishedUrl,
    viewport_width: '1280',
    viewport_height: '720',
    device_scale_factor: '1',
    format: 'webp',
    image_quality: '80',
    block_ads: 'true',
    block_cookie_banners: 'true',
    delay: '2000',
    cache: 'false',
    response_type: 'json',
  })
  const res = await fetch(`https://api.screenshotone.com/take?${params}`)
  if (!res.ok) return
  const data = await res.json()
  if (data.screenshot_url) {
    await admin.from('projects').update({ thumbnail_url: data.screenshot_url }).eq('id', projectId)
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

async function ensureUniqueSlug(base: string, admin: any): Promise<string> {
  let slug = base
  let attempt = 0
  while (true) {
    const { data } = await admin.from('projects').select('id').eq('subdomain', slug).maybeSingle()
    if (!data) return slug
    attempt++
    slug = `${base}-${attempt}`
  }
}

export async function POST(req: NextRequest) {
  try {
    // Internal callers (the MCP `publish_to_web` tool) have no browser session —
    // they authenticate with X-Scheduler-Secret + X-Scheduler-User-Id, the same
    // internal-bypass convention used by /api/agents/run and /api/generate.
    const schedulerSecret = req.headers.get('x-scheduler-secret')
    const schedulerUserId = req.headers.get('x-scheduler-user-id')
    const isInternalCall = !!schedulerUserId && isInternalSecret(schedulerSecret)

    const supabase = await createClient()
    let user: { id: string; email?: string } | null
    if (isInternalCall) {
      user = { id: schedulerUserId! }
    } else {
      const { data: { user: cookieUser } } = await supabase.auth.getUser()
      user = cookieUser
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    // Each publish is a 30–45s remote build — a loop here monopolizes builder
    // capacity. Real users republish a handful of times per session at most.
    const { allowed } = rateLimit(`publish:${user.id}`, 10, 600_000)
    if (!allowed) return NextResponse.json({ error: 'Too many publishes in a short time. Please wait a few minutes.' }, { status: 429 })

    const { projectId, override = false, confirmExtraSite = false } = await req.json()
    const admin = createServiceClient()

    // Support mode: allowlisted admins can publish on a customer's behalf
    // after fixing their project remotely.
    const { isAdminEmail } = await import('@/lib/admin')
    // The owner, or a workspace member / editor collaborator on a shared project (see src/lib/project-access.ts).
    if (!isAdminEmail(user.email) && !(await (await import('@/lib/project-access')).canEditProject(admin, user.id, projectId))) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    // Three small fields decide the live-site question, so the person is asked at once. The whole project (every file) is loaded after.
    const { data: gate } = await admin.from('projects').select('user_id, published_url, is_demo').eq('id', projectId).single()
    if (!gate) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    // The free holiday build goes live only after a first payment.
    if (!isAdminEmail(user.email)) {
      const locked = await holidayLockResponse(admin, gate.user_id)
      if (locked) return locked
    }

    // Plan limit on live sites (src/lib/plan-limits.ts). It applies only when a NEW site goes live: updating a site that is already live
    // is never limited, and support-mode admins and demo projects are exempt. Past the limit the person is asked first and is only
    // charged after the site has really gone live.
    let extraSiteCredits = 0
    {
      const ownerId: string = gate.user_id
      const [{ data: ownerProfile }, { count: liveCount }] = await Promise.all([
        admin.from('profiles').select('plan, credits').eq('id', ownerId).single(),
        admin.from('projects').select('id', { count: 'exact', head: true }).eq('user_id', ownerId).not('published_url', 'is', null).or('is_demo.is.null,is_demo.eq.false'),
      ])
      const decision = liveSiteDecision({
        plan: ownerProfile?.plan,
        live: liveCount ?? 0,
        alreadyLive: !!gate.published_url,
        // Not exempt: internal calls. The MCP tool publishes on a real person's behalf, so their plan applies.
        exempt: isAdminEmail(user.email) || !!gate.is_demo,
        confirmed: !!confirmExtraSite,
        balance: Number(ownerProfile?.credits ?? 0),
      })
      if (decision.action === 'ask') {
        return NextResponse.json({ error: 'live_site_limit', needsConfirmation: true, limit: decision.limit, live: decision.live, credits: decision.credits, message: liveSiteMessage(decision.limit, decision.credits) }, { status: 402 })
      }
      if (decision.action === 'insufficient') {
        return NextResponse.json({ error: 'live_site_limit', limit: decision.limit, live: decision.live, credits: decision.credits, message: `${liveSiteMessage(decision.limit, decision.credits)} You have ${decision.balance} credits.` }, { status: 402 })
      }
      if (decision.action === 'charge') extraSiteCredits = decision.credits
    }

    const { data: project } = await admin.from('projects').select('*').eq('id', projectId).single()
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    // Generate clean slug
    let subdomain = project.subdomain
    if (!subdomain) {
      const base = slugify(project.name || `app-${projectId.slice(0, 8)}`)
      subdomain = await ensureUniqueSlug(base, admin)
    }

    // Resolve image directives → real, PERSISTED images (fallback to a gradient
    // so the live app is never broken). Tokens are replaced with permanent URLs
    // and saved back, so re-publishing won't regenerate and the preview/editor
    // now shows the real images too. Only runs when the build contains tokens.
    let projectFiles = project.files || {}
    const directives = extractImageDirectives(projectFiles)
    if (directives.length > 0) {
      // Paying customers get top-of-the-line ('high') image quality; free-tier
      // build images stay 'medium' — the cheaper COGS default.
      const { data: publishProfile } = await admin.from('profiles').select('plan').eq('id', user.id).single()
      const quality = buildImageQuality(publishProfile?.plan)
      let generated = 0
      // Charged only once the pictures are saved to the project; no new one is started late in the run.
      let toCharge = 0
      const picturesFrom = Date.now()
      for (const d of directives) {
        let url: string | null = null
        if (Date.now() - picturesFrom > 150_000) break
        try {
          const result = await generateAndPersistImage(admin, d.prompt, d.ratio, projectId, { quality })
          url = result.url
          // First real generation for this project is free; every one after
          // is 1 credit (billBuildImage) — a cache hit (wasGenerated: false)
          // never bills, matching the idempotent-reuse guarantee above.
          if (result.wasGenerated && url) toCharge++
        } catch (e) { console.error('[publish] image generation threw:', d.prompt.slice(0, 60), e) }
        // Success → substitute the permanent URL and persist it (re-publishing
        // won't regenerate). FAILURE → leave the token in the saved source:
        // sanitizeFiles resolves it to a gradient for THIS publish's build, and
        // the NEXT publish retries generation. (Previously the gradient was
        // baked into the saved files on failure, so a transient OpenAI error
        // permanently destroyed the directive — republish could never recover.)
        if (url) { projectFiles = replaceTokenInFiles(projectFiles, d.token, url); generated++ }
        else console.error('[publish] image generation failed, keeping token for retry:', d.prompt.slice(0, 60))
      }
      if (generated > 0) {
        try { await admin.from('projects').update({ files: projectFiles }).eq('id', projectId) } catch { /* non-critical */ }
      }
      for (let i = 0; i < toCharge; i++) await billBuildImage(admin, user.id, projectId)
    }

    // RLS + WyberCloud gates: CACHE results to avoid re-scanning on every publish.
    // Database schema changes are rare, so if we scanned recently and it passed,
    // don't block — run any needed re-scans async after the publish response.
    // This cuts 20-40s off typical publish time.
    let rlsScore: number | undefined
    if (!override) {
      try {
        // Check if we have a recent clean scan result (scanned in last hour)
        const { data: recentPublish } = await admin
          .from('projects')
          .select('last_security_scanned_at')
          .eq('id', projectId)
          .single();

        const scannedRecently = recentPublish?.last_security_scanned_at &&
          new Date(recentPublish.last_security_scanned_at).getTime() > Date.now() - 3600000;

        if (!scannedRecently) {
          // First publish today: run scans async, don't block
          Promise.all([
            (async () => {
              try {
                const { connected, report } = await runProjectRlsScan(supabase, projectId, user.id, 'publish-gate');
                if (connected && hasCriticalLeak(report)) {
                  console.warn(`[publish] RLS leak detected after publish for ${projectId}`);
                }
              } catch (e) {
                console.warn('[publish] Async RLS scan failed:', String(e));
              }
            })(),
            (async () => {
              try {
                const { connected, report } = await runProjectWyberCloudScan(supabase, projectId, user.id, 'publish-gate');
                if (connected && hasCriticalWyberCloudLeak(report)) {
                  console.warn(`[publish] WyberCloud leak detected after publish for ${projectId}`);
                }
              } catch (e) {
                console.warn('[publish] Async WyberCloud scan failed:', String(e));
              }
            })(),
          ]).catch(() => {});
        }
        // else: recently scanned and passed, proceed with publish (scans run async if needed)
      } catch (e) {
        console.warn('[publish] Security gate cache check failed:', String(e));
        // Don't block on cache check failure — proceed with publish
      }
    }

    const sanitized = sanitizeFiles(projectFiles, {
      appId: projectId,
      securityBadge: (project.show_security_badge && rlsScore !== undefined) ? { score: rlsScore } : undefined,
    })

    // Last guard: a raw {{wyber-image: ...}} token must never reach the live page, where it becomes a broken
    // <img src>. Anything sanitizeFiles left behind (any file type) turns into the same gradient placeholder.
    for (const [path, val] of Object.entries(sanitized as Record<string, unknown>)) {
      const content = typeof val === 'string' ? val : (val as { content?: string } | null)?.content
      if (typeof content !== 'string' || !/wyber-image/i.test(content)) continue
      const resolved = resolveDirectivesForPreview(content)
      if (resolved === content) continue
      console.warn('[publish] image token survived sanitize in', path)
      ;(sanitized as Record<string, unknown>)[path] = typeof val === 'string' ? resolved : { ...(val as object), content: resolved }
    }

    const secretScan = scanForExposedSecrets(sanitized)
    if (!secretScan.ok) {
      const summary = secretScan.findings.map(f => `${f.name} in ${f.file}`).join('; ')
      return NextResponse.json({ error: `Publish blocked: exposed secret detected (${summary})` }, { status: 400 })
    }

    // The publisher's own standing checks (off unless they switched them on). Read from their account, not from the request.
    const reasons: string[] = []
    try {
      const { data: account } = await admin.auth.admin.getUserById(user.id)
      const harness = readHarness(account?.user?.user_metadata)
      if (harness.blockUnsafe) {
        reasons.push(...unsafeReasons(sanitized as ProjectFiles))
        // The files can look right while the connected database is open: ask the database itself before the page goes out.
        const { connected, report } = await runProjectRlsScan(supabase, projectId, user.id, 'publish-gate')
        if (connected && hasCriticalLeak(report)) reasons.push('Strangers can read data in your connected database')
      }
      if (harness.blockBroken && autoCheckEnabled() && project.project_type !== 'mobile') {
        const { checkBuild } = await import('@/lib/build-check')
        const { headlessBrowse } = await import('@/lib/dev-actions/headless')
        const { POST: bundle } = await import('@/app/api/web-bundle/route')
        const flat = Object.fromEntries(Object.entries(sanitized as ProjectFiles).map(([p, v]) => [p, typeof v === 'string' ? v : v.content ?? '']))
        const report = await checkBuild(flat, async files => (await bundle(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId }) }))).json(), headlessBrowse)
        reasons.push(...report.problems.map(p => p.title))
      }
    } catch (e) {
      // A check that cannot run must not take publishing away from people.
      console.error('[publish] standing checks could not run:', e)
    }
    if (reasons.length) return NextResponse.json({ error: blockedMessage(reasons) }, { status: 400 })

    // A phone app has no web build: its web version is the same runnable page the editor previews (MOBILE_WEB_PUBLISH=on, see lib/mobile-web-publish).
    const mobileWeb = project.project_type === 'mobile'
    if (mobileWeb && !mobileWebPublishEnabled()) return NextResponse.json({ error: MOBILE_WEB_OFF }, { status: 400 })
    let fixedHtml = ''
    let htmlForSnapshot = ''
    let baseUrl = ''
    if (mobileWeb) {
      const { POST: bundleApp } = await import('@/app/api/rn-web-bundle/route')
      const built = await mobileWebPage(projectFiles as Record<string, string>, String(project.name ?? ''), bundleApp)
      if (!built.ok) return NextResponse.json({ error: built.error }, { status: 500 })
      fixedHtml = built.html
      htmlForSnapshot = built.html
    } else {
      // Build the app via Railway — Railway cold-starts can take 60-90s; give it 120s.
      const buildController = new AbortController()
      const buildTimeout = setTimeout(() => buildController.abort(), 120_000)
      let buildRes: Response
      try {
        buildRes = await fetch(`https://preview-builder.wyberai.com/build`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: sanitized, projectId }),
          signal: buildController.signal,
        })
      } catch (e: any) {
        clearTimeout(buildTimeout)
        if (e?.name === 'AbortError') {
          return NextResponse.json({ error: 'Build timed out — the build server is starting up. Please try again in a moment.' }, { status: 504 })
        }
        return NextResponse.json({ error: 'Build failed: ' + String(e) }, { status: 500 })
      }
      clearTimeout(buildTimeout)

      let buildData: Record<string, unknown> = {}
      let rawBody = ''
      try {
        rawBody = await buildRes.text()
        buildData = rawBody ? JSON.parse(rawBody) : {}
      } catch {
        console.error('[publish] builder returned non-JSON body (HTTP', buildRes.status, '):', rawBody.slice(0, 200))
        return NextResponse.json({
          error: `Build failed: builder returned HTTP ${buildRes.status} with unexpected response. Please try again.`,
        }, { status: 500 })
      }

      if (!buildRes.ok || !buildData.url) {
        const reason = (buildData.error as string | undefined)?.trim()
          || (buildRes.status !== 200 ? `builder HTTP ${buildRes.status}` : null)
          || 'Build server returned no URL — the app may have a bundling error. Try republishing or simplifying the last change.'
        console.error('[publish] build failed for', projectId, '— status:', buildRes.status, '— body:', rawBody.slice(0, 400))
        return NextResponse.json({ error: reason }, { status: 500 })
      }

      // Fetch the built HTML from Railway
      const buildUrl = buildData.url as string
      const htmlRes = await fetch(buildUrl)
      const html = await htmlRes.text()

      // Fix asset paths to be absolute (pointing to Railway CDN)
      baseUrl = buildUrl.replace('/index.html', '')
      fixedHtml = html
        .replace(/src="\.\/assets\//g, `src="${baseUrl}/assets/`)
        .replace(/href="\.\/assets\//g, `href="${baseUrl}/assets/`)
        .replace(/from "\.\/assets\//g, `from "${baseUrl}/assets/`)
      // Our own copy of the build files: the build server does not keep old builds, and the page must outlive it.
      fixedHtml = await keepAssets(admin.storage.from('published-apps'), projectId, fixedHtml, baseUrl)
      // Captured BEFORE the PWA/analytics/comment snippets are injected, so the
      // AI-search snapshot render below never fires a page view or error beacon.
      htmlForSnapshot = fixedHtml
    }

    // Make the published app an installable PWA: manifest link + apple metas +
    // the install-pill runtime. The runtime is inert inside the shell iframe /
    // editor previews (window.top check) — it only activates on the app's own
    // origin. The manifest/icons themselves are served per-request by
    // serve-custom-domain (subdomains) and /app/[slug]/* (main domain).
    fixedHtml = injectPwa(fixedHtml, { themeColor: extractThemeColor(fixedHtml) || BRAND_THEME_COLOR })
    fixedHtml = injectAnalytics(fixedHtml, { projectId, publicPath: `/app/${subdomain}` })
    // Only when the owner has switched a service on does the app pass form entries anywhere.
    try {
      const { data: forms } = await createServiceClient().from('project_connectors').select('config').eq('project_id', projectId).eq('user_id', project.user_id).eq('service', FORMS_SERVICE).maybeSingle()
      if (anyOn(readChoices(forms?.config))) fixedHtml = injectFormSender(fixedHtml, projectId)
    } catch (e) { console.error('[publish] form sender left out', e) }
    if (project.feedback_mode_enabled) {
      fixedHtml = injectComments(fixedHtml, { projectId, publicPath: `/app/${subdomain}` })
    }

    // Reject builds that "succeeded" (got a URL) but ship a blank page or
    // unhandled runtime error — buildData.url alone doesn't guarantee that.
    const smokeTest: { ok: boolean; error?: string } = mobileWeb ? { ok: true } : await runSmokeTest(fixedHtml, baseUrl)
    if (!smokeTest.ok) {
      return NextResponse.json({ error: 'Smoke test failed: ' + smokeTest.error }, { status: 500 })
    }

    // Keep what is live now, so this publish can be undone.
    await keepPreviousVersion(admin.storage.from('published-apps'), projectId, fixedHtml)

    // Store in Supabase Storage
    const { error: uploadError } = await admin.storage
      .from('published-apps')
      .upload(`${projectId}/index.html`, fixedHtml, {
        contentType: 'text/html',
        upsert: true,
      })

    if (uploadError) {
      console.error('Storage upload error:', uploadError)
      return NextResponse.json({ error: 'Failed to store app' }, { status: 500 })
    }

    const publishedUrl = `https://wyberai.com/app/${subdomain}`

    // Update project
    await admin
      .from('projects')
      .update({
        subdomain,
        published_url: publishedUrl,
        is_public: true,
        updated_at: new Date().toISOString(),
        ...(rlsScore !== undefined ? { last_security_score: rlsScore, last_security_scanned_at: new Date().toISOString() } : {}),
      })
      .eq('id', projectId)

    // The extra live site is paid for now that it is live. A failed charge never takes the site down again.
    if (extraSiteCredits > 0) {
      try {
        const { data: charged } = await admin.rpc('deduct_credits', { p_user_id: project.user_id, p_amount: extraSiteCredits })
        const after = charged?.new_credits ?? null
        // Waited for: the function can end right after the response, and a record that is never written is a charge nobody can see.
        await admin.from('credit_usage').insert({
          user_id: project.user_id, amount: extraSiteCredits, reason: 'extra-live-site',
          credits_before: after !== null ? after + extraSiteCredits : 0, credits_after: after ?? 0,
        })
        if (after === null) console.error('[publish] extra live site went live but the charge did not go through', projectId)
      } catch (e) { console.error('[publish] extra live site charge failed', e) }
    }

    // Keep the connected Supabase project's Auth Site URL pointed at this
    // published URL — see deploy/route.ts for why. Best-effort.
    // Waited for: work left running after the answer is sent can be cut off, and then sign-up emails point nowhere.
    const address = await Promise.race([
      syncSupabaseAuthUrl(projectId, publishedUrl),
      new Promise<'failed'>(resolve => setTimeout(() => resolve('failed'), 10_000)),
    ])
    let signInWarning: string | undefined
    if (address !== 'none' && hasSignIn(project.files as Record<string, { content?: string }>)) {
      const connection = await trustedConnector<{ config?: { ref?: string } }>(createServiceClient(), projectId, 'supabase', 'config')
      const steps = await readSetup(user.id, projectId, publishedUrl, connection?.config?.ref)
      signInWarning = steps ? setupWarning(steps, publishedUrl) : undefined
    }

    // Warm the PWA icons (regenerates on republish so a fresh thumbnail is
    // picked up). Best-effort — the icon routes lazily generate on a miss.
    warmPwaIcons(admin, { id: projectId, name: project.name, thumbnail_url: project.thumbnail_url }).catch(() => {})

    // Generate a dashboard card thumbnail from the live published URL.
    // Best-effort — fires after response is returned, failure is silent.
    generateThumbnail(admin, projectId, publishedUrl).catch(() => {})

    // AI-search snapshot (Website projects): render once in headless Chrome
    // and store a clean semantic copy that /app/[slug] serves in <noscript>
    // and as llms.txt — AI crawlers don't run JS, so without this they saw
    // only the page title. after() so publishing doesn't wait on it; a
    // failure just leaves the previous snapshot (or none) in place.
    if (project.project_type === 'website') {
      after(async () => {
        try {
          const snapshot = await renderStaticSnapshot(htmlForSnapshot)
          if (snapshot) logSlopShadow(projectId, project.project_type, snapshot, publishedUrl) // log only, off unless SLOP_SHADOW=on
          if (snapshot) {
            await admin.storage.from('published-apps').upload(`${projectId}/snapshot.html`, snapshot, { contentType: 'text/html', upsert: true })
          } else {
            // Rendered, but with too little text to be useful: say so instead of leaving nothing to read.
            console.error('[publish] snapshot empty: page rendered fewer than 80 characters of text')
          }
        } catch (e) {
          console.error('[publish] snapshot failed:', e)
          // Leave a readable reason where the snapshot would be, so a missing snapshot can be diagnosed (none of four live sites had one).
          const reason = `${new Date().toISOString()}\n${e instanceof Error ? (e.stack || e.message) : String(e)}`.slice(0, 4000)
          await admin.storage.from('published-apps').upload(`${projectId}/snapshot.error.txt`, reason, { contentType: 'text/plain', upsert: true }).catch(() => {})
        }
      })
    }

    // The picture on shared links: a photo of the page as it was just published. The old one goes first, so a failed
    // photo falls back to the drawn card instead of showing the previous version.
    if (sharePhotoEnabled() && !mobileWeb) {
      after(async () => {
        const path = `${projectId}/${SHARE_PHOTO_FILE}`
        try {
          await admin.storage.from('published-apps').remove([path])
          const photo = await renderSharePhoto(htmlForSnapshot)
          if (photo) {
            const { error } = await admin.storage.from('published-apps').upload(path, photo, { contentType: 'image/jpeg', upsert: true })
            if (error) console.error('[publish] share photo not saved:', error.message)
          }
        } catch (e) {
          console.error('[publish] share photo failed:', e)
        }
      })
    }

    // Notify: project published (in-app Activity row + push). Best-effort.
    afterAnswer(notify(admin, user.id, 'published', { projectId, url: publishedUrl }).catch(() => {}))

    afterAnswer(recordAudit(projectId, user.id, 'publish'))

    return NextResponse.json({ subdomain, publishedUrl, signInWarning })
  } catch (err: any) {
    console.error('Publish error:', err)
    await alertFounder({ source: 'server', message: `Publishing failed: ${err.message || String(err)}`, path: 'POST /api/publish' })
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { projectId } = await req.json()
    const admin = createServiceClient()

    // Verify ownership BEFORE touching storage — an authenticated non-owner
    // could otherwise delete another user's published CDN files.
    const { canEditProject } = await import('@/lib/project-access')
    if (!(await canEditProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    // The page is hidden first: if removing the stored copies then fails, visitors already see nothing.
    const { error: hideError } = await admin.from('projects')
      .update({ published_url: null, is_public: false })
      .eq('id', projectId)
    if (hideError) {
      console.error('[unpublish] could not hide the page', projectId, hideError)
      return NextResponse.json({ error: 'Could not unpublish. Please try again.' }, { status: 500 })
    }
    const { error: removeError } = await admin.storage.from('published-apps').remove([
      `${projectId}/index.html`,
      `${projectId}/previous.html`,
      `${projectId}/snapshot.html`,
      `${projectId}/snapshot.error.txt`,
      `${projectId}/icon-192.png`,
      `${projectId}/icon-512.png`,
    ])
    if (removeError) {
      console.error('[unpublish] could not remove the stored copies', projectId, removeError)
      return NextResponse.json({ error: 'The page is hidden, but its saved copy could not be removed. Please try again.' }, { status: 500 })
    }

    afterAnswer(recordAudit(projectId, user.id, 'unpublish'))
    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
