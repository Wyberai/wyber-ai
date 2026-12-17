import type { User } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/server';
import { sendWelcomeEmail, sendAdminSignupAlert } from '@/lib/email';
import { REFERRAL_LIMIT } from '@/lib/referral';
import { attributionToProfileColumns } from '@/lib/signup-attribution';
import { xpToProfileColumns } from '@/lib/intent/experiment';

// The post-authentication side effects every sign-in path (OAuth, clicked
// magic link, typed OTP code) must run exactly once per real account:
// profile creation, country tagging, welcome email, referral/student perks,
// and the server-side Meta conversion event. Extracted from /auth/callback
// so the OTP-verify path (which authenticates client-side via verifyOtp,
// never touching that route) doesn't silently skip all of it.
type SupabaseServer = {
  from: (table: string) => any;
};

export interface OnboardParams {
  user: User;
  supabase: SupabaseServer;
  ipCountry?: string | null;
  refCode?: string | null;
  origin: string;
  next: string;
  clientIp?: string | null;
  userAgent?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  /** Raw wyber_attr cookie value (first-touch source), see lib/signup-attribution. */
  attribution?: string | null;
  /** Raw wyber_xp cookie ("<anonId>.<variant>") from the visitor-intent experiment. */
  experiment?: string | null;
}

export async function onboardUser({ user, supabase, ipCountry, refCode, origin, next, clientIp, userAgent, fbp, fbc, attribution, experiment }: OnboardParams): Promise<{ isFirstSignup: boolean }> {
  const isStudent = !!(user.email?.endsWith('.edu') || user.email?.includes('.edu.'));

  // Backstop the handle_new_user trigger: create the row at the base 30 if it
  // didn't run. ignoreDuplicates → never overwrites an existing balance/plan.
  // Written as the server: a person's own sign-in may not set credits or a plan (migration 20261207120000).
  await (await createAdminClient()).from('profiles').upsert({
    id: user.id,
    email: user.email ?? '',
    credits: 30,
    plan: 'free',
    onboarded: true,
    updated_at: new Date().toISOString(),
  }, {
    onConflict: 'id',
    ignoreDuplicates: true,
  });

  if (ipCountry) {
    try { await supabase.from('profiles').update({ country: ipCountry }).eq('id', user.id); } catch { /* column may not exist yet */ }
  }

  const cleanRefCode = (refCode || '').trim().toUpperCase().slice(0, 32);

  let isFirstSignup = false;
  try {
    const admin = await createAdminClient();
    const { data: firstTime } = await admin
      .from('profiles')
      .update({ welcome_sent: true })
      .eq('id', user.id)
      .eq('welcome_sent', false)
      .select('id')
      .maybeSingle();
    if (firstTime?.id) {
      isFirstSignup = true;

      // First-touch attribution. Best-effort: the signup_* columns come from
      // a migration, so a missing column or bad cookie must never affect the
      // signup itself.
      try {
        const cols = attributionToProfileColumns(attribution);
        if (cols) await admin.from('profiles').update(cols).eq('id', user.id);
      } catch { /* columns may not exist yet */ }

      // Which experiment group they were in (separate update: a missing column
      // here must not block the attribution columns above, or signup itself).
      try {
        const xp = xpToProfileColumns(experiment);
        if (xp) await admin.from('profiles').update(xp).eq('id', user.id);
      } catch { /* columns may not exist yet */ }

      if (user.email) {
        const fullName = (user.user_metadata?.full_name as string | undefined);
        const provider = (user.app_metadata?.provider as string | undefined);
        // Branch the welcome-email opener by acquisition source. `_fbc` is the
        // Meta Pixel's own cookie — it's only ever set when the page loaded
        // with a `fbclid` param, i.e. a genuine Meta/Instagram ad click — so
        // this reuses existing ad-attribution plumbing instead of adding new
        // UTM cookie capture just for email copy.
        const welcomeSource: import('@/lib/email').WelcomeSource = cleanRefCode ? 'referral' : fbc ? 'paid-ads' : 'organic';
        sendWelcomeEmail(user.email, fullName, welcomeSource).catch(() => {});
        sendAdminSignupAlert(user.email, provider).catch(() => {});

        const { sendMetaEvent } = await import('@/lib/meta-capi');
        await sendMetaEvent({
          eventName: 'CompleteRegistration',
          eventId: `reg_${user.id}`,
          email: user.email,
          eventSourceUrl: `${origin}${next}`,
          clientIp: clientIp ?? null,
          userAgent: userAgent ?? null,
          fbp: fbp ?? null,
          fbc: fbc ?? null,
        });
      }

      try {
        if (isStudent) {
          await admin.rpc('adjust_credits', { p_user_id: user.id, p_delta: 50 });
          await admin.from('profiles').update({ is_student: true }).eq('id', user.id);
        }

        const ownCode = user.id.slice(0, 8).toUpperCase();
        await admin.from('profiles').update({ referral_code: ownCode })
          .eq('id', user.id).is('referral_code', null);

        if (cleanRefCode) {
          const { data: referrer } = await admin.from('profiles')
            .select('id, referral_count')
            .eq('referral_code', cleanRefCode).maybeSingle();
          // Once a code has paid out REFERRAL_LIMIT times it stops working
          // entirely — no referred_by link, no new-account welcome bonus.
          // Previously only the referrer's payout was capped (at 5, not 3)
          // while new accounts kept farming the welcome bonus off the same
          // link indefinitely — confirmed live, one code was reused across
          // 4 accounts in ~3 hours with no ceiling on the new-account side
          // at all.
          //
          // The referrer's own 50-credit reward no longer pays out here —
          // it used to fire at signup regardless of whether the referred
          // friend ever paid, which just farmed free signups. It now pays
          // out on that friend's first real payment instead (see
          // rewardReferrerOnFirstPayment in lib/referral.ts, called from
          // the Dodo webhook).
          const referralCount = referrer?.referral_count ?? 0;
          if (referrer && referrer.id !== user.id && referralCount < REFERRAL_LIMIT) {
            await admin.rpc('adjust_credits', { p_user_id: user.id, p_delta: 20 });
            await admin.from('profiles').update({ referred_by: referrer.id }).eq('id', user.id);
            await admin.from('profiles').update({ referral_count: referralCount + 1 }).eq('id', referrer.id);
            if (user.email) sendAdminSignupAlert(user.email, `referred by ${cleanRefCode}`).catch(() => {});
          }
        }
      } catch (e) { console.error('signup perks (referral/student) failed:', e); }
    }
  } catch (e) { console.error('welcome/signup-alert failed:', e); }

  return { isFirstSignup };
}
