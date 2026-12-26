import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { generateImageB64, persistImage, imageKey } from '@/lib/generate-image-persist';
import { rateLimitDb } from '@/lib/rate-limit-db';
import { IMAGE_GEN_COST } from '@/lib/credits';
import { holidayPicturesFree } from '@/lib/offers/holiday-server';

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimitDb(`img-gen:${user.id}`, 15, 10 * 60 * 1000);
    if (!limited.allowed) return NextResponse.json({ error: 'Too many images at once. Try again in a few minutes.' }, { status: 429 });

    const { prompt, size = '1024x1024', projectId } = await req.json();
    if (!prompt || typeof prompt !== 'string') return NextResponse.json({ error: 'Prompt required' }, { status: 400 });

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: 'Image generation not configured — add OPENAI_API_KEY to .env.local' }, { status: 503 });
    }

    const admin = createServiceClient();

    // Same price as a standard regenerate, except while the holiday offer covers this project's pictures.
    const covered = typeof projectId === 'string' && await holidayPicturesFree(admin, user.id, projectId);
    const cost = covered ? 0 : IMAGE_GEN_COST;

    // Balance check up front, so an OpenAI call is never made that cannot be charged.
    if (cost > 0) {
      const { data: profile } = await admin.from('profiles').select('credits').eq('id', user.id).single();
      if ((profile?.credits ?? 0) < cost) {
        return NextResponse.json({ error: `Not enough credits — this needs ${cost}.` }, { status: 402 });
      }
    }

    const b64 = await generateImageB64(prompt.slice(0, 800), size);
    if (!b64) return NextResponse.json({ error: 'Generation failed — you were not charged. Try again.' }, { status: 502 });

    // Persist to durable storage → a PERMANENT url. (DALL·E's own url expires in
    // ~1h, which previously left images broken once inserted into an app.)
    const url = await persistImage(admin, b64, imageKey(user.id, prompt, size));
    if (!url) return NextResponse.json({ error: 'Could not store the generated image — you were not charged.' }, { status: 500 });

    // Charge only once there is a picture to hand over. A failed charge is logged and never takes the picture away.
    let credits: number | null = null;
    if (cost > 0) {
      try {
        const { data: result } = await admin.rpc('deduct_credits', { p_user_id: user.id, p_amount: cost });
        credits = result?.new_credits ?? null;
        admin.from('credit_usage').insert({
          user_id: user.id, amount: cost, reason: 'image-generate',
          credits_before: credits !== null ? credits + cost : null, credits_after: credits,
        }).then(() => {}, () => {});
      } catch (e) {
        console.error('[img-gen] charge failed (image already delivered):', e);
      }
    }

    return NextResponse.json({ url, creditsCharged: cost, credits });
  } catch (err) {
    console.error('[img-gen] error', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
