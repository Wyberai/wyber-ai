import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { detectProvider, type DnsProvider } from '@/lib/dns-provider'
import { dnsRecordFor, VERCEL_A_IP } from '@/lib/dns-records'
import { domainDecision, domainMessage } from '@/lib/plan-limits'

// dashboardUrl is a function — resolve it to a plain string before returning
// from an API route, since NextResponse.json() silently drops function props.
function serializeProvider(provider: DnsProvider | null, domain: string) {
  return provider ? { name: provider.name, dashboardUrl: provider.dashboardUrl(domain) } : null
}

// Where users point their domain (the records live in src/lib/dns-records.ts, shared with the freelancer's hand-off
// message). Apex (root) domains cannot use a CNAME, they need an A record to Vercel's anycast IP; subdomains (www) use a CNAME.
// Accepted CNAME targets (back-compat with older "point at wyberai.com" guidance)
const ACCEPTED_CNAME = ['cname.vercel-dns.com', 'vercel-dns.com', 'wyberai.com', 'vercel.app']

// Returns the correct DNS record a given domain should add.
const recordFor = dnsRecordFor

async function verifyDNS(domain: string, _projectId: string): Promise<{ verified: boolean; error?: string }> {
  try {
    // 1. CNAME pointing at Vercel / WyberAI (used for subdomains like www)
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${domain}&type=CNAME`, {
      headers: { Accept: 'application/dns-json' }
    })
    const data = await res.json()
    if (data.Answer) {
      const cnames = data.Answer.filter((r: any) => r.type === 5) // CNAME = type 5
      if (cnames.some((r: any) => ACCEPTED_CNAME.some(t => r.data?.includes(t)))) {
        return { verified: true }
      }
    }

    // 2. A record pointing specifically at Vercel's IP (used for apex domains).
    //    We must NOT accept *any* A record — a registrar parking IP would falsely verify.
    const aRes = await fetch(`https://cloudflare-dns.com/dns-query?name=${domain}&type=A`, {
      headers: { Accept: 'application/dns-json' }
    })
    const aData = await aRes.json()
    const aRecords = (aData.Answer ?? []).filter((r: any) => r.type === 1) // A = type 1
    if (aRecords.some((r: any) => r.data === VERCEL_A_IP)) {
      return { verified: true }
    }
    if (aRecords.length > 0) {
      return { verified: false, error: `Domain points to ${aRecords[0].data}, not Vercel (${VERCEL_A_IP}). Update your A record.` }
    }

    return { verified: false, error: 'DNS not configured yet — add the record below, then verify again (can take up to 24h to propagate).' }
  } catch {
    return { verified: false, error: 'Could not verify DNS' }
  }
}

// POST /api/custom-domain — add or verify custom domain
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { projectId, domain, action } = await req.json()

    if (!projectId || !domain) {
      return NextResponse.json({ error: 'projectId and domain required' }, { status: 400 })
    }

    // Clean the domain
    const cleanDomain = domain.toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .trim()

    const admin = await createAdminClient()

    // Verify project belongs to user
    const { data: project } = await admin
      .from('projects')
      .select('id, name, subdomain, is_public, user_id, custom_domain')
      .eq('id', projectId)
      .single()

    // The owner, or a workspace member / editor collaborator on a shared project.
    const { canEditProject } = await import('@/lib/project-access')
    if (!project || !(await canEditProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    // Custom domains are a paid feature (pricing lists them under Builder+),
    // and they serve WITHOUT the free-tier "Built with WyberAi" badge — so an
    // ungated connect would both undercut the upgrade and bypass attribution.
    // Exceptions: a domain the user BOUGHT through Wyber (that purchase was
    // itself paid), and support-mode admins acting on a customer's behalf.
    if (action !== 'verify') {
      const { isAdminEmail } = await import('@/lib/admin')
      if (!isAdminEmail(user.email)) {
        const { data: prof } = await admin.from('profiles').select('plan').eq('id', user.id).single()
        const { data: bought } = await admin
          .from('domain_purchases')
          .select('id')
          .eq('user_id', user.id)
          .eq('domain', cleanDomain)
          .eq('status', 'purchased')
          .maybeSingle()
        if (!bought && (prof?.plan ?? 'free') === 'free') {
          return NextResponse.json({
            error: 'Connecting your own domain is available on any paid plan. Upgrade to connect it — or buy a new domain right here and it works on any plan.',
          }, { status: 402 })
        }
        // A plan's number of custom domains (src/lib/plan-limits.ts). A domain bought through WyberAi, or one already on this project, is never refused.
        if (!bought) {
          const { count: used } = await admin.from('projects').select('id', { count: 'exact', head: true })
            .eq('user_id', project.user_id).not('custom_domain', 'is', null).neq('id', projectId)
          const decision = domainDecision({ plan: prof?.plan, used: used ?? 0, exempt: false, alreadyOnThisProject: project.custom_domain === cleanDomain })
          if (decision.action === 'deny') return NextResponse.json({ error: domainMessage(decision.limit), limit: decision.limit, used: decision.used }, { status: 402 })
        }
      }
    }

    if (action === 'verify') {
      // Check if DNS is configured
      const { verified, error } = await verifyDNS(cleanDomain, projectId)
      
      if (verified) {
        // Register domain with Vercel so it routes correctly
        const VERCEL_TOKEN = process.env.WYBERAI_DOMAINS || process.env.VERCEL_TOKEN
        const VERCEL_TEAM_ID = process.env.VERCEL_TEAM_ID
        const VERCEL_PROJECT_ID = process.env.VERCEL_PROJECT_ID || 'prj_pTqy3kMHCQ6CTOrkbCXVuCETb0bZ'
        
        if (VERCEL_TOKEN) {
          try {
            // Add domain to Vercel project
            await fetch(`https://api.vercel.com/v10/projects/${VERCEL_PROJECT_ID}/domains${VERCEL_TEAM_ID ? `?teamId=${VERCEL_TEAM_ID}` : ''}`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${VERCEL_TOKEN}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: cleanDomain }),
            })
          } catch (e) {
            console.warn('Vercel domain registration failed (non-critical):', e)
          }
        }

        // Save the custom domain
        await admin.from('projects').update({
          custom_domain: cleanDomain,
          custom_domain_verified: true,
          updated_at: new Date().toISOString(),
        }).eq('id', projectId)

        return NextResponse.json({ 
          verified: true, 
          domain: cleanDomain,
          message: 'Domain verified and connected!' 
        })
      }

      const rec = recordFor(cleanDomain)
      const provider = await detectProvider(cleanDomain)
      return NextResponse.json({
        verified: false,
        error,
        provider: serializeProvider(provider, cleanDomain),
        instructions: {
          ...rec,
          message: `Add ${rec.type === 'A' ? 'an' : 'a'} ${rec.type} record: ${rec.name} → ${rec.value}. If your domain uses email (e.g. Zoho/Google), leave existing MX records untouched.`
        }
      })
    }

    // Default: save domain as pending and return DNS instructions
    await admin.from('projects').update({
      custom_domain: cleanDomain,
      custom_domain_verified: false,
      updated_at: new Date().toISOString(),
    }).eq('id', projectId)

    const rec = recordFor(cleanDomain)
    const provider = await detectProvider(cleanDomain)
    return NextResponse.json({
      domain: cleanDomain,
      verified: false,
      provider: serializeProvider(provider, cleanDomain),
      instructions: {
        step1: provider
          ? `Go to ${provider.name} — we detected this domain's nameservers point there.`
          : `Go to your DNS provider / domain registrar (e.g. Namecheap, GoDaddy, Cloudflare, Zoho).`,
        step2: rec.type === 'A'
          ? `This is a root domain, so add an A record (root domains can't use CNAME):`
          : `Add a CNAME record:`,
        record: rec,
        step3: `Leave any existing MX records (email) untouched — only add/replace the website record above.`,
        step4: `Click "Verify DNS" below. DNS changes can take up to 24 hours to propagate.`,
      }
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// DELETE /api/custom-domain — remove custom domain
export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { projectId } = await req.json()
    const admin = await createAdminClient()

    const { canEditProject } = await import('@/lib/project-access')
    if (!projectId || !(await canEditProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    await admin.from('projects').update({
      custom_domain: null,
      custom_domain_verified: false,
    }).eq('id', projectId)

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
