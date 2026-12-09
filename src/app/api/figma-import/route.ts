import { overAiAllowance } from '@/lib/ai-allowance'
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models';
import { loggedFetch } from '@/lib/ai-usage'
import { FIGMA_AI_TIMEOUT_MS, importFromFigma } from '@/lib/figma-import'

const FIGMA_SYSTEM = `You are an expert at converting Figma designs to React/Next.js code. Given a Figma file structure, generate a production-ready React component with inline styles. Extract colors, typography, spacing, layout, and component structure. Return ONLY the React component code, no explanation, no markdown. Export as default.`

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const tooMany = await overAiAllowance(user.id)
  if (tooMany) return tooMany

  const { figmaUrl, figmaToken } = await req.json();
  if (!figmaUrl) return NextResponse.json({ error: 'Figma URL required' }, { status: 400 });

  const match = figmaUrl.match(/figma\.com\/(?:file|design)\/([a-zA-Z0-9]+)/);
  if (!match) return NextResponse.json({ error: 'Invalid Figma URL. Use a share link from Figma.' }, { status: 400 });

  const fileKey = match[1];
  const token = figmaToken || process.env.FIGMA_ACCESS_TOKEN;
  if (!token) return NextResponse.json({ error: 'Figma access token required.' }, { status: 400 });

  const out = await importFromFigma({
    fileKey, token,
    write: async (fileName, structure) => {
      try {
        const claudeRes = await loggedFetch('app/api/figma-import', 'https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' },
          signal: AbortSignal.timeout(FIGMA_AI_TIMEOUT_MS),
          body: JSON.stringify({
            model: CHEAP_MODEL,
            thinking: CHEAP_THINKING,
            max_tokens: 4000,
            system: FIGMA_SYSTEM,
            messages: [{ role: 'user', content: `Convert this Figma design to React. File: "${fileName}"\n\nStructure:\n${structure}` }],
          }),
        })
        if (!claudeRes.ok) return { ok: false as const, status: claudeRes.status }
        const claudeData = await claudeRes.json().catch(() => ({}))
        const text = Array.isArray(claudeData.content) ? claudeData.content.find((b: { type?: string }) => b.type === 'text')?.text : ''
        return { ok: true as const, text: String(text ?? '') }
      } catch {
        return { ok: false as const, status: 0 }
      }
    },
  })
  if (!out.ok) return NextResponse.json({ error: out.error }, { status: out.status })
  return NextResponse.json({ fileName: out.fileName, code: out.code, pages: out.pages })
}