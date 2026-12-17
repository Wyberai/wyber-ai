import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { createCloudSQLInstance, generateInstanceName } from '@/lib/google-cloud-sql'
import { encrypt } from '@/lib/secrets-crypto'
import { wyberCloudCreationPaused, WYBERCLOUD_PAUSED_MESSAGE } from '@/lib/wybercloud-pause'
import { DATABASES_FULL_MESSAGE, databaseDecision, databaseMessage } from '@/lib/plan-limits'

const GCP_REGION = process.env.GOOGLE_CLOUD_REGION || 'us-central1'

// A Postgres identifier must start with a letter/underscore, contain only
// letters/digits/underscores, and fit in 63 bytes. Users pick their own
// database name (this used to be hardcoded to 'wyberai_db' for everyone,
// which is exactly what showed up when auditing a fresh project) — sanitize
// rather than trust it verbatim since it goes straight into a CREATE DATABASE
// statement's identifier position.
function sanitizeDbName(raw: string | undefined, fallbackSeed: string): string {
  const base = (raw || fallbackSeed || 'app')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  const withValidStart = /^[a-z]/.test(base) ? base : `db_${base}`
  return (withValidStart || 'app_db').slice(0, 63)
}

const MIN_PASSWORD_LENGTH = 8

// String(err) on a Supabase PostgrestError or other plain thrown object
// produces the literal string "[object Object]" — useless in both the API
// response and server logs. Prefer a real message field, fall back to a
// JSON dump for anything else.
function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object') {
    const withMessage = err as { message?: unknown }
    if (typeof withMessage.message === 'string') return withMessage.message
    try { return JSON.stringify(err) } catch { /* fall through */ }
  }
  return String(err)
}

export async function POST(req: NextRequest) {
  // First, before anything is read or requested: no new server while creation is paused, whoever is asking.
  if (wyberCloudCreationPaused()) return NextResponse.json({ error: WYBERCLOUD_PAUSED_MESSAGE, paused: true }, { status: 503 })

  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { projectId, dbName, dbPassword, region = GCP_REGION } = await req.json()
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 })
    if (dbPassword !== undefined && String(dbPassword).length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json({ error: `Database password must be at least ${MIN_PASSWORD_LENGTH} characters.` }, { status: 400 })
    }

    const admin = await createAdminClient()

    // WyberCloud databases are free for 2 years (the launch offer in the Terms), but each one is a real billed Google Cloud SQL server. So a
    // plan has a number of them, and the number that can exist at once is capped to what the Google Cloud credits can carry
    // (src/lib/plan-limits.ts). Rows still marked "provisioning" after an hour are old failed attempts and are not counted.
    // Support-mode admins are exempt.
    const { data: profile } = await admin
      .from('profiles')
      .select('plan')
      .eq('id', user.id)
      .single()
    const { isAdminEmail } = await import('@/lib/admin')
    const staleBefore = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const activeRows = () => admin
      .from('cloud_databases')
      .select('id', { count: 'exact', head: true })
      .or(`status.eq.ready,and(status.eq.provisioning,created_at.gt.${staleBefore})`)
    const [{ count: databasesInUse }, { count: databasesTotal }] = await Promise.all([
      activeRows().eq('user_id', user.id),
      activeRows(),
    ])
    const decision = databaseDecision({ plan: profile?.plan, used: databasesInUse ?? 0, totalActive: databasesTotal ?? 0, exempt: isAdminEmail(user.email) })
    if (decision.action === 'deny') {
      return NextResponse.json({ error: databaseMessage(decision.limit), limit: decision.limit, used: decision.used }, { status: 402 })
    }
    if (decision.action === 'full') {
      return NextResponse.json({ error: DATABASES_FULL_MESSAGE, full: true }, { status: 503 })
    }
    const creditsToCharge = decision.credits

    // Verify project ownership
    const { data: project } = await admin
      .from('projects')
      .select('id, name')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // Guard against a double-click (or two tabs) firing this twice before the
    // first request's row exists yet — each call kicks off a REAL, billable
    // GCP Cloud SQL instance before ever touching this table, so without this
    // check a duplicate submit silently provisions a second real instance
    // that never gets a cloud_databases row (the second insert collides and
    // throws), leaving an orphaned, untracked GCP resource. Client-side
    // button disabling helps but isn't authoritative (races, multiple tabs).
    const { data: existing } = await admin
      .from('cloud_databases')
      .select('id, status')
      .eq('wyber_project_id', projectId)
      .in('status', ['provisioning', 'ready'])
      .limit(1)
      .maybeSingle()

    if (existing) {
      return NextResponse.json({
        error: existing.status === 'ready'
          ? 'This project already has a database.'
          : 'A database is already being provisioned for this project.',
      }, { status: 409 })
    }

    // Kick off Cloud SQL instance creation — this is async and takes
    // 5-10 minutes. We store the operation name and poll it from
    // /api/cloud/create-database/status instead of blocking this request.
    const sanitizedDbName = sanitizeDbName(dbName, project.name)

    let gcpInstanceName: string
    let operationName: string | undefined
    let postgresPassword: string

    try {
      gcpInstanceName = generateInstanceName(projectId, project.name)
      console.log(`[cloud-create-database] Requesting Cloud SQL instance: ${gcpInstanceName}`)

      const sqlInstance = await createCloudSQLInstance(gcpInstanceName, {
        region,
        database: sanitizedDbName,
        password: dbPassword,
      })

      operationName = sqlInstance.operationName || undefined
      postgresPassword = sqlInstance.password
    } catch (gcpErr) {
      console.error('[cloud-create-database] Google Cloud SQL provisioning failed:', gcpErr)
      return NextResponse.json({
        error: 'Failed to provision database on Google Cloud SQL',
        details: errMessage(gcpErr),
      }, { status: 502 })
    }

    const cloudDatabaseId = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2)

    try {
      // Insert cloud database record in 'provisioning' state — the
      // frontend polls /api/cloud/create-database/status until it flips
      // to 'ready' (or 'failed').
      const { error: dbInsertErr } = await admin
        .from('cloud_databases')
        .insert({
          id: cloudDatabaseId,
          wyber_project_id: projectId,
          user_id: user.id,
          gcp_instance_name: gcpInstanceName,
          operation_name: operationName,
          db_name: sanitizedDbName,
          db_user: 'postgres',
          region,
          status: 'provisioning',
        })

      if (dbInsertErr) {
        console.error('[cloud-create-database] Failed to insert cloud_databases:', dbInsertErr)
        throw dbInsertErr
      }

      // Stash the generated password now (encrypted) so the status-poll
      // step can finish wiring up project_connectors once the host IP
      // is known, without needing to re-derive or re-generate it.
      const encryptedPassword = encrypt(postgresPassword)
      const { error: connectorErr } = await admin
        .from('project_connectors')
        .upsert({
          project_id: projectId,
          user_id: user.id,
          service: 'cloud-database',
          api_key: encryptedPassword,
          config: { ref: cloudDatabaseId, user: 'postgres', database: sanitizedDbName },
          connected_at: new Date().toISOString(),
        }, { onConflict: 'project_id,service' })

      if (connectorErr) {
        console.error('[cloud-create-database] Failed to insert project_connectors:', connectorErr)
        throw connectorErr
      }

      // Charged now that the server has really been requested and recorded; a failed request above costs nothing.
      if (creditsToCharge > 0) {
        try {
          const { data: charged } = await admin.rpc('deduct_credits', { p_user_id: user.id, p_amount: creditsToCharge })
          const after = charged?.new_credits ?? null
          // Waited for: the function can end right after the response, and a record that is never written is a charge nobody can see.
          await admin.from('credit_usage').insert({
            user_id: user.id, amount: creditsToCharge, reason: 'cloud-database-create',
            credits_before: after !== null ? after + creditsToCharge : 0, credits_after: after ?? 0,
          })
          if (after === null) console.error('[cloud-create-database] database requested but the charge did not go through', cloudDatabaseId)
        } catch (e) { console.error('[cloud-create-database] charge failed', e) }
      }

      return NextResponse.json({
        success: true,
        cloudDatabaseId,
        gcpInstanceName,
        dbName: sanitizedDbName,
        status: 'provisioning',
        creditsCharged: creditsToCharge,
        message: 'Provisioning your free WyberCloud database. This takes 5-10 minutes.',
      })
    } catch (err) {
      console.error('[cloud-create-database] Database insertion failed:', err)
      return NextResponse.json({
        error: 'Failed to store database credentials',
        details: errMessage(err),
      }, { status: 500 })
    }
  } catch (err) {
    console.error('[cloud-create-database] Unexpected error:', err)
    return NextResponse.json({
      error: errMessage(err),
    }, { status: 500 })
  }
}
