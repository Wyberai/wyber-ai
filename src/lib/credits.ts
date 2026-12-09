/**
 * Central credit metering — single source of truth for all credit costs.
 * Keep all cost logic here; routes import from here, never hardcode elsewhere.
 */

import { CODE_MODEL } from './models'

export type ModelTier = 'fast' | 'default' | 'premium' | 'fable' | 'gpt' | 'wybercode'
export type ModelProvider = 'anthropic' | 'openai' | 'wybercode'
/**
 * Real DB plan values written to profiles.plan by the Dodo webhook
 * (src/app/api/dodo/webhook/route.ts) and the free/cancellation reset
 * (src/lib/plan-grants.ts FREE_ON_CANCEL). 'business' never existed on Dodo —
 * it was a leftover from the pre-Dodo Stripe integration and is kept out of
 * this union on purpose so it can't silently resurface.
 */
export type PlanId = 'free' | 'spark' | 'starter' | 'builder' | 'pro' | 'growth' | 'scale'
export type ActionType =
  | 'small-edit'
  | 'component'
  | 'web-build'
  | 'mobile-build'
  | 'website-build'
  | 'saas-build'
  | 'plan'
  | 'security-scan'
  | 'seo-scan'
  | 'agent-create'
  | 'agent-run'
  | 'workflow-create'
  | 'workflow-run'
  | 'ai-helper'
  | 'image-gen'
  | 'hero-image-gen'
  | 'audio-gen'
  | 'execution'
  | 'employee-run'
  | 'gtm-icp-sequence'
  | 'gtm-lead-enrich'
  | 'preview-access'

/**
 * Anthropic model IDs for each tier. Two-model policy (src/lib/models.ts):
 * every Claude tier resolves to CODE_MODEL — no Opus or Fable. The tier names
 * survive only because pricing and stored usage rows still reference them;
 * /api/generate no longer accepts a client-chosen tier at all, so this map is
 * a safety net for any path that still names one.
 */
export const MODEL_IDS: Record<ModelTier, string> = {
  fast:    CODE_MODEL,
  default: CODE_MODEL,
  premium: CODE_MODEL,
  fable:   CODE_MODEL,
  // GPT-5.6 Sol — OpenAI's current flagship for complex reasoning/coding with
  // Functions tool support, confirmed against OpenAI's live model catalog
  // (developers.openai.com/api/docs/models, checked 2026-07-26). Still an
  // env-var override, not hardcoded, so it can be swapped without a deploy
  // once this tier sees real usage.
  gpt:     process.env.OPENAI_CODING_MODEL_ID || 'gpt-5.6-sol',
  // Placeholder label — wybercode.ts actually calls two separate self-hosted
  // model ids (WYBERCODE_PATCH_MODEL_ID / WYBERCODE_FULLGEN_MODEL_ID)
  // depending on whether a page is a template patch or a full generation.
  // This entry exists so MODEL_IDS stays exhaustive over ModelTier.
  wybercode: 'wybercode (self-hosted, two-tier)',
}

/** Which provider actually serves a given tier — a thin, additive lookup so
 * MODEL_IDS keeps its existing string-value shape (plan/route.ts and others
 * already consume MODEL_IDS.<tier> as a bare string) instead of changing that
 * contract for every existing caller just to add one new provider. */
export const MODEL_PROVIDERS: Record<ModelTier, ModelProvider> = {
  fast: 'anthropic', default: 'anthropic', premium: 'anthropic', fable: 'anthropic',
  gpt: 'openai',
  wybercode: 'wybercode',
}

/**
 * Cost multiplier relative to fast/Sonnet (1.0 there would mean "same price
 * as Sonnet" — despite the name, these are relative to BASE_COSTS, which is
 * itself calibrated at the Sonnet rate; see creditCost()). Only governs the
 * actions that still use flat BASE_COSTS × multiplier pricing — builds
 * (web-build/mobile-build/website-build/saas-build) moved to tiered pricing
 * (BUILD_TIER_COSTS above) and no longer read this at all; small-edit never
 * did. Remaining consumers: component, agent-create/run, workflow-create/run,
 * ai-helper, execution, employee-run, gtm-icp-sequence, gtm-lead-enrich.
 * security-scan/seo-scan moved to flat pricing (see creditCost() below) —
 * not affected by this table.
 *
 * default/premium (Opus) bumped 1.0 → 2.5: checked against Anthropic's
 * published per-token pricing 2026-08-01 — Sonnet $2/$10, Opus $5/$25 per
 * MTok, a ~2.5× ratio, not the old 1.0x-vs-0.5x (2×) this table implied.
 * TODO: Sonnet's $2/$10 is intro pricing through 2026-08-31; it reverts to
 * $3/$15 after, dropping the real ratio to ~1.67×. Recalibrate this constant
 * then (or make it env/date-gated) rather than let it go stale silently.
 *
 * fable left at 2.0 for now even though Fable's real ratio to Sonnet at
 * current pricing ($10/$50 vs $2/$10) is closer to ~5× on output tokens —
 * lower priority than the Opus fix (Fable is a smaller, Pro-only surface);
 * flagged here rather than silently left wrong.
 *
 * `gpt`'s multiplier is a placeholder equal to `default` — it should be
 * recalibrated once real OpenAI coding-model pricing is confirmed (this
 * tier's actual per-token cost is not the same as Anthropic's).
 *
 * `wybercode`'s multiplier is a placeholder too, and for a structurally
 * different reason: self-hosted GPUs are a FIXED cost regardless of usage,
 * not a per-token API bill, so "COGS per build" only becomes measurable once
 * real GKE/vLLM throughput numbers exist (see the plan's Phase 7 — amortized
 * $/hour ÷ real tokens/sec ÷ real shadow-run token counts). Deliberately set
 * low here (below fast/Sonnet) rather than at 1.0 like gpt/premium's
 * placeholders: driving volume onto owned infra is the entire point of this
 * tier, and pricing it at parity with an Anthropic-billed tier would work
 * against that before real COGS data even exists to justify a higher number.
 * Recalibrate with calibrateWyberCodeMultiplier() below once Phase 3/4 have
 * real measurements — do not ship this 0.25 to a real rollout unexamined.
 */
export const MODEL_MULTIPLIERS: Record<ModelTier, number> = {
  fast:    0.5,
  default: 2.5,
  premium: 2.5,
  fable:   2.0,
  gpt:     2.5,
  wybercode: 0.25,
}

/** Human-readable model info for UI */
export const MODEL_META: Record<ModelTier, {
  label: string
  tagline: string
  minPlan: PlanId
  provider: ModelProvider
}> = {
  // minPlan values matched to the pricing page's own feature bullets (present
  // in all 5 locales), which are the clearest evidence of actual intent: the
  // Builder plan advertises "Priority build queue" (= premium's priority
  // queue), and the Pro plan advertises "Fable model access (most powerful)".
  fast:    { label: 'WyberCode 1.0', tagline: 'Fast & smart — great for most apps',     minPlan: 'free',    provider: 'anthropic' },
  default: { label: 'WyberCode 1.0 Max', tagline: 'Higher quality for complex apps',       minPlan: 'starter', provider: 'anthropic' },
  premium: { label: 'WyberCode 1.0 Max (priority)', tagline: 'Same power, priority queue',   minPlan: 'builder', provider: 'anthropic' },
  fable:   { label: 'WyberCode 1.0 Ultra', tagline: 'Most powerful — best for large apps',    minPlan: 'pro',     provider: 'anthropic' },
  // Visible to everyone (free+) — the point of adding a second provider is for
  // it to be a real, try-it-now choice, not another paywalled tier.
  gpt:     { label: 'GPT',     tagline: 'OpenAI — an alternative engine for the same build', minPlan: 'free', provider: 'openai' },
  // Free-tier visible on purpose (mirrors gpt) — also reachable via automatic
  // rollout (see wybercode.ts shouldAutoRouteToWyberCode), independent of
  // this manual dropdown entry. Kill-switched off by default in production
  // until the Phase 3 GKE/vLLM infra actually exists (WYBERCODE_ENABLED).
  wybercode: { label: 'WyberCode Local (beta)', tagline: 'Self-hosted engine — fast & free while in beta', minPlan: 'free', provider: 'wybercode' },
}

/**
 * Generation (coding) charges are the figures below times this factor. Set to 2 on 18 Nov 2026 (owner decision): free and plan
 * credits had already been tripled, so what a build or an edit costs in credits doubled to keep the margin. It applies ONLY to
 * the coding actions (builds, edits, components). Scans, images, audio, agents, workflows, previews and the rest are unchanged.
 * Change it here and every price, the launch-ready floors and the displayed estimates move together.
 */
export const GENERATION_PRICE_FACTOR = 2
const gen = (n: number): number => n * GENERATION_PRICE_FACTOR
const genTable = (t: Record<BuildSizeTier, { fast: number; default: number }>): Record<BuildSizeTier, { fast: number; default: number }> => ({
  small:  { fast: gen(t.small.fast),  default: gen(t.small.default) },
  medium: { fast: gen(t.medium.fast), default: gen(t.medium.default) },
  large:  { fast: gen(t.large.fast),  default: gen(t.large.default) },
  xl:     { fast: gen(t.xl.fast),     default: gen(t.xl.default) },
})

/**
 * Base credit costs at sonnet multiplier (1.0).
 * Multiply by MODEL_MULTIPLIERS[tier] and round.
 */
const BASE_COSTS: Record<ActionType, number> = {
  'small-edit':         gen(2),
  'component':          gen(8),
  'web-build':         gen(30),
  'mobile-build':      gen(30),
  'website-build':     gen(30),
  'saas-build':        gen(30),
  'plan':               5,
  // "Beast" scans — comprehensive deterministic checklists (16 security
  // checks / 18 SEO+AI-search checks) run against the project's real files,
  // reachable from both Wyberman chat and their dedicated tabs. Flat,
  // tier-agnostic price like hero-image-gen/audio-gen/preview-access: these
  // are static-analysis passes, not a model call, so MODEL_MULTIPLIERS tier
  // scaling doesn't apply — 100cr regardless of which model tier is selected.
  'security-scan':    100,
  'seo-scan':         100,
  'agent-create':       5,
  'agent-run':          5,
  'workflow-create':    2,
  'workflow-run':       2,
  'ai-helper':          1,
  'image-gen':          3,
  // High-quality gpt-image-2 regenerate (ImagesPanel's hero-quality toggle).
  // Real COGS ~$0.19/image at 'high' quality; 20cr is a flat, tier-agnostic
  // price (image-gen calls OpenAI, not an Anthropic model, so the usual
  // MODEL_MULTIPLIERS tier scaling doesn't apply — always cost this at the
  // 'default' tier regardless of the user's selected Claude model).
  'hero-image-gen':    60, // was 20; raised 18 Nov 2026 (owner: a hero image is a premium upsell). Real cost is about $0.19, roughly 3 credits.
  // Voiceover/narration generation (ElevenLabs primary, OpenAI TTS fallback —
  // src/lib/audio-gen.ts). Flat, tier-agnostic price like hero-image-gen,
  // same reasoning: this calls a TTS provider, not an Anthropic model, so the
  // usual MODEL_MULTIPLIERS tier scaling doesn't apply. 5cr is an initial
  // estimate (ElevenLabs runs meaningfully more per-character than OpenAI TTS
  // — real COGS should be confirmed against actual per-request text length
  // once this sees real usage, same as hero-image-gen's $0.19/image figure
  // was measured from production).
  'audio-gen':          5,
  'execution':          5,
  'employee-run':       5,
  'gtm-icp-sequence':   3,
  'gtm-lead-enrich':    1,
  // Charged to the project OWNER (not the viewer) once per viewer per project
  // per calendar day when someone opens a QR/mobile preview — see
  // /api/preview-access. Flat, tier-agnostic like hero-image-gen/audio-gen:
  // this isn't a model call at all, it's a bundling/hosting cost.
  'preview-access':     2,
}

// Game previews cost more than app previews (heavier bundle, audio-unlock,
// landscape lock) — a second flat price, not a MODEL_MULTIPLIERS tier, so it
// lives beside BASE_COSTS rather than inside creditCost()'s tier logic.
export const PREVIEW_ACCESS_GAME_COST = 5

// Standard (non-hero) AI image — generated during a build or regenerated from
// the Images panel. Flat 1 credit; one constant so the pricing page can't
// drift from what /api/images/regenerate and billBuildImage charge.
export const IMAGE_GEN_COST = 1

export type BuildSizeTier = 'small' | 'medium' | 'large' | 'xl'
const BUILD_ACTIONS: ActionType[] = ['web-build', 'mobile-build', 'website-build', 'saas-build']

/**
 * Tiered build pricing — replaces the old flat 30cr-per-build price
 * (BASE_COSTS × MODEL_MULTIPLIERS) with a price keyed on real build size,
 * mirroring the pattern 'small-edit' already uses above: hardcoded by
 * (action-is-a-build, size, tier), bypassing MODEL_MULTIPLIERS entirely. The
 * flat price meant a 2-file landing page and a 32-file platform cost the
 * same 30cr, and Opus's 1.0× multiplier (vs Sonnet's 0.5×) implied only a 2×
 * cost ratio when real Anthropic pricing runs ~2.5× (Sonnet $2/$10, Opus
 * $5/$25 per MTok, checked 2026-08-01, intro pricing through 2026-08-31) —
 * together these meant a large Opus build could cost real dollars far above
 * what it was charged (confirmed: a 32-file Opus build measured ~$17 COGS,
 * charged only 30cr).
 *
 * Calibration (estimate — recalibrate once generation_usage_log has real
 * data, same caveat as calibrateWyberCodeMultiplier below): anchored to the
 * SAME measured data point 'small-edit' already uses — $0.52 Opus COGS for a
 * complex edit implies ~21K output tokens at current pricing ($25/MTok), and
 * that edit is priced at 5cr, i.e. ~9.6cr per dollar of Opus COGS. Applying
 * that same rate to representative total-output-token budgets per size tier
 * (covering the WHOLE staged build a scaffold pass buys — the charged
 * scaffold pass plus every free fill batch it authorizes, not just the
 * first call): small ≈20K tokens (≈$0.50 Opus COGS), medium ≈60K (≈$1.50),
 * large ≈160K (≈$4), xl ≈400K (≈$10) — then rounded to clean numbers. XL at
 * 130cr (≈$25 revenue at the Starter rate) still comfortably covers the
 * measured $17 outlier above, unlike the old flat 30cr (≈$5.80). Sonnet
 * ('fast') prices scale down from Opus by roughly its real ~2.5× cheaper
 * per-token rate, not the old flat 0.5×.
 */
// Doubled from the original {15,25}/{25,45}/{40,80}/{60,130} — the flat
// per-tier price was going underwater on any build landing near the TOP of
// its tier's token range (BUILD_TIER_TOKEN_BUDGET), since the same price
// covers a build at either end. Confirmed live: real Anthropic cost on
// several turns exceeded the revenue these prices implied. Doubling is a
// blunt fix, not a proportional one — a build at the bottom of a tier is now
// comfortably profitable, one at the top is closer to breakeven-plus-margin
// instead of a loss. A real fix would price continuously within each tier
// instead of as a step function; this buys margin back immediately without
// that larger rework.
const BUILD_TIER_COSTS: Record<BuildSizeTier, { fast: number; default: number }> = genTable({
  small:  { fast: 30, default: 50 },
  medium: { fast: 50, default: 90 },
  large:  { fast: 80, default: 160 },
  xl:     { fast: 120, default: 260 },
})

/**
 * Buckets a build into a BuildSizeTier from signals already computed BEFORE
 * generation starts — never from actual token usage, so the price stays
 * fixed and known upfront (no credit-hold / true-up flow). Prefers the real
 * planned file count from the Atlas staged-plan pass when one exists (a
 * concrete signal); falls back to the isComplexBuild HIGH/LOW Haiku
 * classifier for one-shot builds with no plan (a screenshot build, or one
 * whose plan pass failed/came back too small to stage).
 */
export function resolveBuildTier(opts: { totalPlannedFiles?: number; isComplex?: boolean }): BuildSizeTier {
  const { totalPlannedFiles, isComplex } = opts
  if (typeof totalPlannedFiles === 'number' && totalPlannedFiles > 0) {
    if (totalPlannedFiles > 20) return 'xl'
    if (totalPlannedFiles > 10) return 'large'
    if (totalPlannedFiles > 4) return 'medium'
    return 'small'
  }
  return isComplex ? 'large' : 'small'
}

const BUILD_TIER_ORDER: BuildSizeTier[] = ['small', 'medium', 'large', 'xl']

/** Largest planned-file count each tier covers — the inverse of resolveBuildTier. */
const BUILD_TIER_MAX_FILES: Record<Exclude<BuildSizeTier, 'xl'>, number> = { small: 4, medium: 10, large: 20 }

/**
 * A "complete website" from /websites, priced as the sum of the existing
 * per-step prices — not a package price, so a bigger site naturally costs
 * more (founder decision 2026-10-26). Read by the /websites page (shown to
 * visitors) and by the dashboard's upfront credit check for /websites builds,
 * so the number shown and the number required can never drift apart.
 * Build range: one-shot website builds are priced by complexity — simple
 * (small) or complex (large).
 */
export const WEBSITE_LAUNCH_PHOTOS = 4
export const WEBSITE_LAUNCH_EDITS = 5
export function websiteLaunchEstimate(): {
  steps: { key: string; label: string; credits: number; max?: number }[]
  min: number
  max: number
} {
  const steps = [
    { key: 'build', label: 'Build your multi-page website', credits: creditCost('website-build', 'fast', 'small'), max: creditCost('website-build', 'fast', 'large') },
    { key: 'photos', label: `${WEBSITE_LAUNCH_PHOTOS} professional photos`, credits: WEBSITE_LAUNCH_PHOTOS * creditCost('hero-image-gen') },
    { key: 'seo', label: 'SEO + AI-search pass (18 checks + auto-fixes)', credits: creditCost('seo-scan') },
    { key: 'edits', label: `About ${WEBSITE_LAUNCH_EDITS} edits to make it yours`, credits: WEBSITE_LAUNCH_EDITS * creditCost('small-edit', 'fast') },
  ]
  const min = steps.reduce((s, x) => s + x.credits, 0)
  const max = steps.reduce((s, x) => s + (x.max ?? x.credits), 0)
  return { steps, min, max }
}

/**
 * For the first-build credit wall: the biggest build SMALLER than the planned
 * one that the user's balance already covers, at the normal price for that
 * size (creditCost, same as the server charges — no discount). Returns null
 * when not even the smallest build fits. Pricing is untouched; this only
 * lets the user choose a simpler app instead of hitting a dead end.
 */
export function largestAffordableSmallerBuild(
  action: ActionType, plannedTier: BuildSizeTier, credits: number,
): { tier: BuildSizeTier; maxFiles: number; cost: number } | null {
  const below = BUILD_TIER_ORDER.slice(0, BUILD_TIER_ORDER.indexOf(plannedTier)) as Exclude<BuildSizeTier, 'xl'>[]
  for (let i = below.length - 1; i >= 0; i--) {
    const tier = below[i]
    const cost = creditCost(action, 'fast', tier)
    if (cost <= credits) return { tier, maxFiles: BUILD_TIER_MAX_FILES[tier], cost }
  }
  return null
}

/**
 * Representative total output-token budget each tier's fixed price above is
 * calibrated against (see the BUILD_TIER_COSTS comment) — used ONLY to
 * detect a build that ran well outside what its tier assumed, never to set
 * the sticker price itself (that stays fixed and known before generation,
 * per the tiered-not-metered decision). A single fixed number per tier can
 * never fully cover the real spread within that tier — a "Large" build
 * scaled from the measured $17-COGS/32-file data point down to ~18 files
 * still lands close to the 80cr sticker price at only ~1.5x margin, so nudge
 * this budget down before the multiplier below if real data shows Large/XL
 * running hot more often than not.
 */
const BUILD_TIER_TOKEN_BUDGET: Record<BuildSizeTier, number> = {
  small: 20_000,
  medium: 60_000,
  large: 160_000,
  xl: 400_000,
}

// A build running more than this multiple of its tier's assumed token budget
// gets a capped top-up on top of the fixed sticker price. This is the one
// thing a fixed-tier price structurally cannot do alone: protect against a
// build that lands well outside what its tier assumed — the measured
// $17-COGS-for-30cr case that motivated moving off flat pricing in the first
// place. Below this line, price stays exactly the fixed number shown
// upfront, no exceptions — this is a safety valve for the tail, not a
// reintroduction of usage metering for the common case.
const OVERAGE_THRESHOLD_MULTIPLIER = 1.75

function tierPrice(t: BuildSizeTier, modelTier: ModelTier, table: Record<BuildSizeTier, { fast: number; default: number }> = BUILD_TIER_COSTS): number {
  const costs = table[t]
  return modelTier === 'fast' ? costs.fast : costs.default
}

/**
 * Capped top-up credit charge for a build whose REAL output-token usage
 * (summed across the whole staged build — the charged scaffold pass plus
 * every free fill batch it authorized, not just the first call) ran
 * significantly hotter than its tier assumed. Returns 0 when usage is within
 * OVERAGE_THRESHOLD_MULTIPLIER of the tier's assumed budget — the fixed
 * sticker price already shown to the user is the final price for the
 * overwhelming majority of builds.
 *
 * The top-up is capped at the jump to the next tier's price (or, for xl,
 * the same large→xl increment, since there's no tier above it to borrow
 * from) so a single build can never be charged an unbounded amount — this
 * is deliberately a bounded safety valve, not open-ended metering.
 */
export function computeOverageCharge(opts: {
  buildTier: BuildSizeTier
  modelTier: ModelTier
  actualOutputTokens: number
}): number {
  const { buildTier, modelTier, actualOutputTokens } = opts
  const budget = BUILD_TIER_TOKEN_BUDGET[buildTier]
  if (actualOutputTokens <= budget * OVERAGE_THRESHOLD_MULTIPLIER) return 0
  const isTop = buildTier === 'xl'
  const capFrom = isTop ? 'large' : buildTier
  const capToIndex = isTop ? BUILD_TIER_ORDER.length - 1 : BUILD_TIER_ORDER.indexOf(buildTier) + 1
  const capTo = BUILD_TIER_ORDER[capToIndex]
  const cap = tierPrice(capTo, modelTier) - tierPrice(capFrom, modelTier)
  return Math.max(1, cap)
}

/**
 * Compute the credit cost for an action + model tier.
 * Always at least 1 credit.
 */
/**
 * Real tiered edit settlement — replaces the old capped overage formula
 * (`Math.min(extraPasses * cost, cost * 4)`, maxing out at 8cr regardless of
 * actual work done). Confirmed live: a "Settings page" edit request fanned
 * out into a full Supabase auth system, then a 6-page marketing site — real
 * measured cost ~$10, billed a handful of 2cr small-edit turns.
 *
 * Edits have no upfront file-count plan to classify from the way builds do
 * (the completeness-check "architect" planner call runs CONCURRENTLY with
 * the real edit, not before it — confirmed via generate/route.ts and
 * production logs showing two near-simultaneous /api/generate POSTs), so
 * there's nothing to price against before the work happens. Instead, price
 * from the SAME real output-token total already collected for the old
 * overage check, using the same tiers/token budgets builds already use
 * (a build and an edit that both emit 150K output tokens did comparable
 * work) — but unlike `computeOverageCharge` (which caps a build at ONE
 * tier step up, because a build's initial tier guess is assumed roughly
 * right), an edit starts with NO size classification at all, so a
 * small-edit-priced request that did XL-build-sized work must be able to
 * land on XL pricing directly, not be capped one step above a 2cr floor.
 */
// Doubled from the original {2,5}/{10,18}/{22,40}/{45,85} — same reasoning as
// BUILD_TIER_COSTS above: a turn landing near the top of a tier (e.g. ~58K
// output tokens, near the 60K "medium" ceiling) was settling at the same
// price as one at the bottom (~21K tokens), and the real Anthropic cost on
// the heavier end exceeded what that price covered. Confirmed live: a
// single Spark customer's edit turns this session ran real cost up to $0.59
// while settling at the same 10 credits as turns costing a third of that.
const EDIT_TIER_COSTS: Record<BuildSizeTier, { fast: number; default: number }> = genTable({
  small:  { fast: 4,  default: 10 },
  medium: { fast: 20, default: 36 },
  large:  { fast: 44, default: 80 },
  xl:     { fast: 90, default: 170 },
})

// Same thresholds BUILD_TIER_TOKEN_BUDGET already uses — comparable output
// volume implies comparable real cost regardless of whether it arrived via
// a "build" or an "edit" action type.
const EDIT_TIER_TOKEN_BUDGET = BUILD_TIER_TOKEN_BUDGET

/** Reverse lookup: which tier does this much REAL output represent. */
export function resolveEditTierFromTokens(totalOutputTokens: number): BuildSizeTier {
  if (totalOutputTokens > EDIT_TIER_TOKEN_BUDGET.large) return 'xl'
  if (totalOutputTokens > EDIT_TIER_TOKEN_BUDGET.medium) return 'large'
  if (totalOutputTokens > EDIT_TIER_TOKEN_BUDGET.small) return 'medium'
  return 'small'
}

/**
 * Additional credits to charge for an edit whose real output tokens landed
 * in a heavier tier than what was already collected upfront. Returns 0 for
 * the overwhelming majority of edits (small, within budget) — this is a
 * settlement on top of the flat small-edit charge already taken, not a
 * replacement for it; the two together always equal the resolved tier's
 * sticker price.
 */
export function computeEditSettlement(opts: {
  alreadyCharged: number
  modelTier: ModelTier
  actualOutputTokens: number
}): number {
  const { alreadyCharged, modelTier, actualOutputTokens } = opts
  const tier = resolveEditTierFromTokens(actualOutputTokens)
  const owed = tierPrice(tier, modelTier, EDIT_TIER_COSTS)
  return Math.max(0, owed - alreadyCharged)
}

/**
 * Rough credit-cost estimate for a plausible NEXT feature, used by the
 * out-of-credits upsell (see /api/credits/next-feature-suggestions) to show
 * "this would cost ~Ncr" next to an AI-suggested feature. Reuses the same
 * EDIT_TIER_COSTS numbers a real edit that size is actually charged from —
 * never a separate, made-up pricing table that could drift from reality.
 */
export function estimateFeatureCost(sizeTier: BuildSizeTier, modelTier: ModelTier = 'default'): number {
  return tierPrice(sizeTier, modelTier, EDIT_TIER_COSTS)
}

export function creditCost(action: ActionType, tier: ModelTier = 'default', buildTier?: BuildSizeTier): number {
  // Edits are priced explicitly, not by multiplier. Same pricing for all users.
  // Small edits: 4cr (fast) or 10cr (default) — matches EDIT_TIER_COSTS.small
  // so a genuinely small edit is charged once upfront with no settlement top-up.
  if (action === 'small-edit') return tier === 'fast' ? gen(4) : gen(10)
  // Tiered build pricing (see BUILD_TIER_COSTS above) — only applies when the
  // caller actually resolved a size tier; omitting buildTier (an older client,
  // or a call site not yet updated) falls through to the flat price below so
  // this ships without a hard cutover.
  if (buildTier && BUILD_ACTIONS.includes(action)) {
    const costs = BUILD_TIER_COSTS[buildTier]
    return tier === 'fast' ? costs.fast : costs.default
  }
  // hero-image-gen/audio-gen call an image/TTS provider, never an Anthropic
  // or OpenAI coding model — MODEL_MULTIPLIERS tier scaling doesn't apply to
  // them (see BASE_COSTS comments). Forced to 1× here, not just by omitting
  // the tier argument at call sites, so a future caller that DOES pass a
  // tier (e.g. 'fable', 2×) can't silently break the documented flat price.
  if (action === 'hero-image-gen' || action === 'audio-gen' || action === 'preview-access' || action === 'security-scan' || action === 'seo-scan') return BASE_COSTS[action]
  const base = BASE_COSTS[action]
  const multiplier = MODEL_MULTIPLIERS[tier]
  return Math.max(1, Math.round(base * multiplier))
}

/**
 * What a build costs across its size tiers, smallest to largest, for the price table in Settings. Builds are charged by size, so one
 * flat figure would be wrong; this reads the same tier table the server charges from.
 */
export function buildPriceRange(action: 'web-build' | 'mobile-build', tier: ModelTier): { low: number; high: number } {
  return { low: creditCost(action, tier, 'small'), high: creditCost(action, tier, 'xl') }
}

/**
 * UI-facing cost estimate — same logic, just renamed for clarity.
 * Pass sizeHint 'small' | 'medium' | 'large' to pick the right action bucket.
 */
export function estimateCost(
  tier: ModelTier,
  sizeHint: 'edit' | 'component' | 'build' | 'mobile' | 'agent' | 'workflow' | 'image' | 'run' = 'build',
): number {
  const actionMap: Record<typeof sizeHint, ActionType> = {
    edit:      'small-edit',
    component: 'component',
    build:     'web-build',
    mobile:    'mobile-build',
    agent:     'agent-create',
    workflow:  'workflow-create',
    image:     'image-gen',
    run:       'execution',
  }
  return creditCost(actionMap[sizeHint], tier)
}

// Exhaustive over PlanId — adding a plan id to the PlanId union without adding
// it here is a COMPILE ERROR, not a silent runtime fallback to rank 0. This is
// the direct fix for the bug where every live Dodo plan except the
// coincidentally-named 'pro' fell through an old free|pro|business lookup to
// rank 0 (same as a free user), making `premium`/`fable` unreachable by any
// real paying customer. Ranks below are ordered by the plan's real monthly
// credit allotment (src/lib/plans.ts PLAN_FACTS / dodo webhook PlanConfig).
export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  spark: 0,
  starter: 1,
  builder: 2,
  pro: 3,
  growth: 4,
  scale: 5,
}

// Sonnet (fast) = free; Opus (default) = Starter+; premium = Builder+; Fable = Pro+.
const MIN_TIER_RANK: Record<ModelTier, number> = { fast: 0, default: 1, premium: 2, fable: 3, gpt: 0, wybercode: 0 }

/** Plans that may use a given model tier */
export function tierAllowedForPlan(tier: ModelTier, plan: string): boolean {
  // `plan` comes from the DB as a raw string, not the PlanId type, so an
  // unrecognized value (a bad row, a future plan not yet added to PLAN_RANK)
  // still needs a safe runtime fallback — but PLAN_RANK itself being exhaustive
  // over PlanId means that fallback can only ever trigger for genuinely
  // invalid data, not for a real plan someone forgot to wire up.
  const rank = PLAN_RANK[plan as PlanId] ?? 0
  return rank >= MIN_TIER_RANK[tier]
}

/**
 * Derive a real wybercode multiplier from measured GPU-hour COGS, replacing
 * the MODEL_MULTIPLIERS.wybercode placeholder above. Pure function — plug in
 * real numbers once the plan's Phase 3 load test and Phase 4 shadow-run data
 * exist; this is intentionally NOT wired into creditCost() automatically,
 * since a multiplier change should be a deliberate, reviewed decision, not a
 * side effect of some other code path recomputing it live.
 *
 * marginTarget mirrors the same margin discipline credits.ts already applies
 * to measured Anthropic COGS (see the "$0.52 COGS" comment on 'small-edit'
 * above) — default 3x is a starting assumption, not a verified figure.
 */
export function calibrateWyberCodeMultiplier(opts: {
  /** Blended $/hour across both GPU node pools (patch-tier + full-gen-tier),
   * at realistic utilization — not raw on-demand list price. */
  amortizedDollarsPerGpuHour: number
  /** Measured tokens/sec under vLLM continuous batching at production-like
   * concurrency — NOT a synthetic single-stream benchmark. */
  measuredTokensPerSecond: number
  /** Average output tokens per build, measured from real shadow-run data
   * (blended across template-hit patch calls and full-gen fallback calls). */
  avgOutputTokensPerBuild: number
  /** What a 'web-build' action (BASE_COSTS['web-build'] = 30) should cost in
   * real dollars to hit the target margin over COGS. */
  marginTarget?: number
  /** What $1 of platform revenue corresponds to in credits, for converting a
   * dollar COGS figure into a multiplier relative to BASE_COSTS. */
  dollarsPerCredit: number
}): number {
  const { amortizedDollarsPerGpuHour, measuredTokensPerSecond, avgOutputTokensPerBuild, dollarsPerCredit } = opts
  const marginTarget = opts.marginTarget ?? 3
  const dollarsPerToken = amortizedDollarsPerGpuHour / 3600 / measuredTokensPerSecond
  const cogsPerBuild = dollarsPerToken * avgOutputTokensPerBuild
  const targetCreditsPerBuild = (cogsPerBuild * marginTarget) / dollarsPerCredit
  const multiplier = targetCreditsPerBuild / BASE_COSTS['web-build']
  return Math.max(0, multiplier)
}
