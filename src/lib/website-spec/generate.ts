import { checkCopy } from '../build-checks/copy-check'
import { checkPlan } from '../build-checks/plan-check'
import { scrubClaims } from '../build-spec/claims'
import { askForJson } from '../build-spec/ask'
import { parseFactsFromPrompt, stripFactsSuffix } from '../build-spec/facts'
import { buildLanguagePrompt, languagesFromReply, validateLanguageReply } from '../build-spec/languages'
import type { ModelCall, ModelReply } from '../build-spec/types'
import { buildCopyPrompt, normalizeCopy, validateCopy } from './copy'
import { askLookBrief, drawLook } from '../build-spec/look'
import { slopGate, slopGateEnabled } from '../pipeline/slop-gate'
import { withLaunchPack, summaryFromWebsite } from '../launch-pack'
import { copyGuidance, lookGuidance, resolvePlaybook, type CategoryPlaybook } from '../reference/playbooks'
import { claimUnique, designKey, wantsSameDesign, rotateBriefColour, type DesignRegistry } from '../build-spec/design-registry'
import { repairLengths } from '../build-spec/trim'
import { planWebsite } from './plan'
import { renderWebsite, type Translations } from './render'
import { makeImmersive } from '../immersive-build'
import { buildTranslatePrompt, completeTranslation, translatable, validateTranslation } from './translate'
import type { BuildSpec, LangId, OwnerFacts, SiteCopy } from './types'

// Kept so existing imports keep working; the implementations live in the shared core (src/lib/build-spec).
export { parseFactsFromPrompt, parseFactsSuffix } from '../build-spec/facts'
export { parseJsonObject } from '../build-spec/json'
export type { ModelReply }

export interface GenerateDeps {
  /** One non-streaming model call. In production this is Sonnet; tests inject a fake. */
  writeCopy: ModelCall
  /** Shared record of every design ever built: a build must claim a design nobody has, unless the user asked for the same one. */
  designs?: DesignRegistry | null
  /** Plan and copy checks (lib/build-checks). Left out, nothing is checked beyond the copy rules. */
  checks?: { review: ModelCall; onReviewUsage?: (reply: ModelReply) => void }
}
export interface GenerateInput {
  prompt: string
  /** Same id, same direction and variants. Use the project or build id. */
  seed: string
  facts?: OwnerFacts
  directionId?: string | null
  avoid?: string[]
  /** The kind chosen by the Understand step, when it is switched on. */
  kind?: import('./types').IntentId
}
export type GenerateResult =
  | { ok: true; text: string; spec: BuildSpec; usage: { inputTokens: number; outputTokens: number }; notes: string[]; paths: string[] }
  | { ok: false; reason: string; usage: { inputTokens: number; outputTokens: number } }

/** The page composition as a short string: which header, hero, sections and flips this plan uses. Part of the design fingerprint. */
export function websiteLayoutKey(s: BuildSpec): string {
  const l = s.layout
  if (!l) return ''
  return [...Object.values(l.sx ?? {}), l.rhythm, l.heroFlip ? 1 : 0, l.heroMediaFirst ? 1 : 0, l.aboutFlip ? 1 : 0, l.contactFlip ? 1 : 0, s.hero, s.header].join('.')
}

const TRANSLATE_TIMEOUT_MS = 70000
/** A little under the route's 220 s spec timeout (WEBSITE_SPEC_TIMEOUT_MS), leaving room to render. */
const TOTAL_BUDGET_MS = 200000
/** Past this point there is no time to check the copy and still finish. */
const CHECK_COPY_BEFORE_MS = 110000

export async function generateWebsite(input: GenerateInput, deps: GenerateDeps): Promise<GenerateResult> {
  const t0 = Date.now()
  const usage = { inputTokens: 0, outputTokens: 0 }
  const onUsage = (r: ModelReply) => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens }
  const notes: string[] = []
  let spec: BuildSpec
  // REFERENCE_PLAYBOOK=on (default off): what the strongest sites in this category do guides the look and the words.
  let playbook: CategoryPlaybook | null = null
  try {
    // The art director decides how this business should look; a direction the owner chose in Plan Mode is never overridden.
    const facts = input.facts ?? parseFactsFromPrompt(input.prompt)
    // Checked before anything is written or a design is claimed, so a rejected plan is never built.
    let kind = input.kind
    if (deps.checks) {
      const checked = await checkPlan(input.prompt, k => planWebsite(input.prompt, { seed: input.seed, facts, kind: k }), kind, deps.checks.review, deps.checks.onReviewUsage)
      notes.push(...checked.notes)
      if (!checked.ok) return { ok: false, reason: checked.reason, usage }
      kind = checked.kind
    }
    playbook = await resolvePlaybook(stripFactsSuffix(input.prompt), deps.writeCopy, onUsage)
    if (playbook) notes.push(`reference: ${playbook.id} playbook (${playbook.id === 'drafted' ? 'drafted, not researched' : playbook.basis.startsWith('Researched') ? 'researched' : 'written from general knowledge'})`)
    const brief = input.directionId ? null : await askLookBrief(stripFactsSuffix(input.prompt) + (playbook ? `${'\n'}${'\n'}` + lookGuidance(playbook) : ''), 'website', deps.writeCopy, onUsage)
    if (!brief && !input.directionId) notes.push('look: kept the keyword choice')
    // THE RULE: a design that exists is never built again unless the user asked for exactly that. Draw with new seeds until one is free.
    const sameOnPurpose = Boolean(input.directionId) || wantsSameDesign(input.prompt)
    // Colour rotates per industry: of the families that all suit this business, take the one recent builds have used least.
    const rotatedBrief = brief && !sameOnPurpose ? await rotateBriefColour(brief, deps.designs, input.seed) : brief
    const picked = await claimUnique({
      seed: input.seed, registry: sameOnPurpose ? null : deps.designs, owner: input.seed, industry: rotatedBrief?.industry, family: rotatedBrief?.palette,
      build: seed => {
        const art = rotatedBrief ? drawLook(rotatedBrief, seed, 'website', { named: !!facts.name, avoid: input.avoid }) : null
        return planWebsite(input.prompt, { seed, facts, directionId: art?.directionId ?? input.directionId, avoid: input.avoid, look: art?.look, kind, clinicParts: playbook?.id === 'dental' })
      },
      keyOf: s => designKey({ directionId: s.direction.id, look: s.look, layout: websiteLayoutKey(s) }),
      directionOf: s => s.direction.id,
    })
    if (!picked.unique) notes.push('design: every draw was already taken, the last one was used')
    if (picked.attempts > 1) notes.push('design: drew ' + picked.attempts + ' times to get one nobody has')
    spec = picked.value
  } catch (e) { return { ok: false, reason: 'plan: ' + String(e), usage } }
  if (spec.brief.note) notes.push(spec.brief.note)
  if (spec.brief.unsupported.length) notes.push('Not built yet: ' + spec.brief.unsupported.join(', '))

  // The model decides the language toggles from the whole brief (a place list cannot know that a Nagpur business may want Marathi and
  // Hindi, or that an export brand wants none). The rule-based answer from the plan stays as the fallback if the call fails.
  // It runs while the copy is being written, so it adds no waiting time (the spec path has a fixed time budget).
  let langPromise: Promise<{ ok: true; value: { languages: string[] } } | { ok: false; problems: string[] }> | null = null
  if (!/\b(english only|only in english|no hindi|no translation)\b/i.test(input.prompt)) {
    const lp = buildLanguagePrompt(stripFactsSuffix(input.prompt) + (spec.brief.facts.city ? `\nCity: ${spec.brief.facts.city}` : ''))
    langPromise = askForJson<{ languages: string[] }>({ call: deps.writeCopy, system: lp.system, user: lp.user, onUsage, timeoutMs: 20000, attempts: 1, validate: validateLanguageReply })
  }

  const { system, user } = buildCopyPrompt(spec, stripFactsSuffix(input.prompt), playbook ? copyGuidance(playbook) : undefined)
  const written = await askForJson<SiteCopy>({ scrub: scrubClaims, prepare: v => repairLengths(v, validateCopy(spec, v as SiteCopy)),
    call: deps.writeCopy, system, user, onUsage,
    validate: v => validateCopy(spec, v as SiteCopy).map(i => `${i.path}: ${i.message}`),
  })
  if (!written.ok) return { ok: false, reason: 'copy: ' + written.problems.slice(0, 12).map(p => '- ' + p).join('\n'), usage }
  let copy = normalizeCopy(spec, written.value)
  if (deps.checks && Date.now() - t0 > CHECK_COPY_BEFORE_MS) notes.push('copy check: skipped, not enough time left')
  else if (deps.checks) {
    const checked = await checkCopy(spec, copy, input.prompt, { write: deps.writeCopy, review: deps.checks.review, onWriteUsage: onUsage, onReviewUsage: deps.checks.onReviewUsage })
    notes.push(...checked.notes)
    if (!checked.ok) return { ok: false, reason: checked.reason, usage }
    copy = checked.copy
  }
  // SLOP_GATE=on: every visible string is read for stock phrases, invented proof, dashes and the like; cheap tells are fixed in code and the
  // rest is sent back once. The result is kept only if it still passes the same length and shape checks as the original copy.
  if (slopGateEnabled()) {
    const gated = await slopGate(copy, { call: deps.writeCopy, brief: stripFactsSuffix(input.prompt), onUsage })
    if (validateCopy(spec, gated.value).length === 0) { copy = gated.value; notes.push(...gated.report.notes) } else notes.push('anti-slop: the cleaned copy broke a length rule, so the original was kept')
  }
  const chosen = langPromise ? await langPromise : null
  if (chosen?.ok) spec.languages = languagesFromReply(chosen.value)
  else if (chosen) notes.push('languages: kept the rule-based choice')

  // Other languages: written by the same model, checked for shape, best effort. A language that fails is left out and the site
  // still ships in English (and any remaining languages); the launch-ready language check then raises it for the free repair pass.
  const translations: Translations = {}
  const others = (spec.languages ?? ['en']).filter((l): l is Exclude<LangId, 'en'> => l !== 'en')
  // The spec path runs inside a fixed time budget (the route abandons it and falls back to the free-form build when it is exceeded), so
  // translations only get what is left of it: a slow copy step must cost a language, never the whole spec build.
  const left = TOTAL_BUDGET_MS - (Date.now() - t0)
  if (others.length && left < 30000) notes.push(others.join(", ") + " translation skipped: not enough time left")
  if (others.length && left >= 30000) {
    const base = translatable(spec, copy)
    await Promise.all(others.map(async lang => {
      const p = buildTranslatePrompt(spec, copy, lang)
      const t = await askForJson<SiteCopy>({
        call: deps.writeCopy, system: p.system, user: p.user, onUsage, timeoutMs: Math.min(TRANSLATE_TIMEOUT_MS, left - 10000), attempts: left > 130000 ? 2 : 1,
        validate: v => validateTranslation(spec, base, v),
      })
      if (t.ok) translations[lang] = completeTranslation(spec, copy, t.value)
      else notes.push(lang + ' translation skipped: ' + t.problems.slice(0, 2).join('; '))
    }))
  }

  let files: Record<string, string>
  try { files = makeImmersive(renderWebsite(spec, copy, translations).files, input.prompt, 'website') } catch (e) { return { ok: false, reason: 'render: ' + String(e), usage } }
  // LAUNCH_PACK=on: the 23 project files, the security and launch checklists and a draft privacy policy and terms ship with the first build.
  files = withLaunchPack('website', files, { name: copy.brand || spec.brief.facts.name || '', prompt: input.prompt, email: spec.brief.facts.email, phone: spec.brief.facts.phone, city: spec.brief.facts.city, plan: summaryFromWebsite(spec, copy, input.prompt) })

  // Entry file last, like the sequential path, so a cut-off never loses it.
  const order = Object.keys(files).sort((a, b) => (a === 'src/App.tsx' ? 1 : 0) - (b === 'src/App.tsx' ? 1 : 0))
  const text = order.map(p => `[progress: Wrote ${p}]\n<file path="${p}">\n${files[p]}\n</file>\n`).join('')
  return { ok: true, text, spec, usage, notes, paths: order }
}
