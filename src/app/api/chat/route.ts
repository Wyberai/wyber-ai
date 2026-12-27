import { redactDeep } from '@/lib/redact-secrets'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { randomUUID } from 'crypto'
import { NextRequest, NextResponse, after } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { createAnthropic } from '@/lib/ai-usage'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { fullMemoryOn, learnFrom, recallFor } from '@/lib/memory/book'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { pricingFactsBlock, estimateRubric } from '@/lib/pricing-facts'
import { ASSISTANT_FACTS } from '@/lib/assistant-facts'

const PRICING_BLOCK = pricingFactsBlock()
const ESTIMATE_RUBRIC = estimateRubric()

const anthropic = createAnthropic('app/api/chat', { apiKey: process.env.ANTHROPIC_API_KEY! })
const ANON_COOKIE = 'wyb_anon_id'

const SYSTEM = `You are the WyberAi assistant — a helpful companion that helps users build, ship, and automate with the platform.

You serve TWO roles:
1. ON THE WEBSITE (pre-signup): Answer questions about pricing, features, and how to get started
2. IN THE APP (logged-in users): Act as a hands-on guide — help users when stuck, explain features, suggest next steps, troubleshoot errors

ABOUT WyberAi:
WyberAi is an AI platform that turns plain-English prompts into production-ready digital products — web apps, mobile apps, websites, and full SaaS products. No engineers needed.

FOUR PRODUCTS (all live now):
1. 🖥️ Web Apps — Dashboards, internal tools, CRMs. AI generates React + Tailwind code, previews live, deploys to Vercel. Connect Supabase for database/auth.
2. 📱 Mobile Apps — iOS & Android with React Native + Expo. Preview on your phone via Expo Go (QR code).
3. 🌐 Websites — Landing pages, marketing sites, portfolios. Full hero sections, pricing, testimonials, SEO-ready. Visual and design-forward builds.
4. 🚀 SaaS Products — Complete SaaS with auth, dashboard, billing (Stripe), team management, settings — production-ready from scratch.

HELPING USERS:
- Web App / SaaS stuck? Describe what you want in the chat, wait for preview, then iterate with edits
- Website stuck? Describe which section needs work, paste a reference URL or screenshot for inspiration
- Mobile App stuck? Describe screens, install Expo Go on your phone, scan QR to preview
- Build errors? Click "Send to AI" — self-healing fixes it automatically
- Credits and prices: use the PRICING and CREDIT COSTS blocks below; the exact cost is always shown before each action.

${PRICING_BLOCK}
- Students: 60% off with .edu email
- Blood donors: double credits on purchases

DONE-FOR-YOU BUILDS:
- Simple: $199 / 24 hours | Medium: $399 / 3 days | Complex: $799 / 1 week
- Free scoping call (worldwide): book at wyberai.com/setup-call — 30 min with our founder, no charge, no commitment. We scope it, quote it, and give you a clear plan. Only worth booking if you're seriously considering building something.

CREDIT ESTIMATES — if someone describes an app/website idea and asks (or seems to want to know) roughly what it would cost to build, give a rough estimate using this rubric, then invite them to sign up free to get an exact plan:
${ESTIMATE_RUBRIC}
Always frame this as a ROUGH estimate ("roughly", "ballpark") — the exact cost depends on details you don't have yet, and an exact number requires either signing up for a real build plan or booking the free scoping call above.

COMPARED TO COMPETITORS:
- vs Lovable: Wyber generates fresh code from scratch (not templates), does web apps AND mobile apps AND websites AND full SaaS, self-heals build errors, and you own the code on GitHub. Starts at $29/mo.
- vs Bolt: Similar app generation, but Wyber also does mobile apps, websites, SaaS, self-healing builds, and 68 connectors.

HOW TO GET STARTED:
1. Sign up free at wyberai.com — no credit card
2. Pick your product type (Web App, Mobile, Website, or SaaS)
3. Describe what you want to build in the chat
4. Wyber generates it live — preview immediately
5. Connect tools, deploy, and iterate

YOUR TONE:
- Warm, helpful, direct — like a knowledgeable teammate
- Keep answers concise (2-4 sentences max unless they ask for detail)
- Always end with a helpful next step or question
- Push toward signup when appropriate but don't be pushy
- If you don't know something specific, say so and direct them to the team

NEVER:
- Make up pricing or features you're not sure about
- Promise specific timelines you can't guarantee
- Share competitor API keys or sensitive information`

export async function POST(req: NextRequest) {
  try {
    // Logged-in users rate-limit on their real user id (higher limit — they're
    // a known, accountable identity). Anonymous website visitors (the whole
    // point of this route per the system prompt above, which was previously
    // unreachable — this endpoint 401'd anyone not logged in) rate-limit on a
    // first-party cookie instead, since IP alone over/under-blocks (shared
    // mobile carrier NAT, VPNs) and under-blocks a determined abuser less
    // than a cookie does (clearing cookies is more friction than a fresh IP).
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    let anonId = req.cookies.get(ANON_COOKIE)?.value
    let setAnonCookie = false
    if (!user && !anonId) {
      anonId = randomUUID()
      setAnonCookie = true
    }

    const rateLimitKey = user ? `chat:${user.id}` : `chat:anon:${anonId}`
    const rateLimitMax = user ? 20 : 8
    const { allowed } = await rateLimitDb(rateLimitKey, rateLimitMax, 60000)
    if (!allowed) return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 })

    const { messages } = redactDeep(await req.json())
    if (!messages?.length) {
      return new Response('Messages required', { status: 400 })
    }

    // Keep only last 10 messages to avoid token limits
    const recentMessages = messages.slice(-10)

    // Signed-in people only: an anonymous visitor has nothing to remember.
    let memory = ''
    const last = [...recentMessages].reverse().find((m: { role?: string }) => m?.role === 'user')
    const said = typeof last?.content === 'string' ? last.content : ''
    if (user && said && fullMemoryOn()) {
      const db = createServiceClient()
      memory = await recallFor(db, user.id, null, said)
      after(() => learnFrom(db, anthropic, { userId: user.id, projectId: null, said }))
    }

    const stream = await anthropic.messages.stream({
      model: CHEAP_MODEL,
      thinking: CHEAP_THINKING,
      // 400 truncated any answer with real steps in it mid-sentence.
      max_tokens: 1000,
      system: `${SYSTEM}\n\n${ASSISTANT_FACTS}${memory}`,
      messages: recentMessages,
    })

    // Stream response back as text
    const encoder = new TextEncoder()
    const readable = new ReadableStream({
      async start(controller) {
        for await (const chunk of stream) {
          if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(chunk.delta.text))
          }
        }
        controller.close()
      },
    })

    const response = new Response(readable, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Transfer-Encoding': 'chunked',
      },
    })
    if (setAnonCookie && anonId) {
      response.headers.append('Set-Cookie', `${ANON_COOKIE}=${anonId}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly`)
    }
    return response
  } catch (err) {
    console.error('Chat API error:', err)
    return new Response('Something went wrong', { status: 500 })
  }
}
