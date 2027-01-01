import { scrubClaims } from '../build-spec/claims'
import { checkAppText } from '../build-checks/app-text-check'
import { askForJson } from '../build-spec/ask'
import { parseFactsFromPrompt, stripFactsSuffix } from '../build-spec/facts'
import type { ModelCall } from '../build-spec/types'
import { chooseShape, specFitCheckEnabled, NOT_A_RECORD_APP } from './choose'
import { APP_LIMITS } from './intents'
import { askLookBrief, drawLook } from '../build-spec/look'
import { slopGate, slopGateEnabled } from '../pipeline/slop-gate'
import { withLaunchPack, summaryFromApp } from '../launch-pack'
import { lookGuidanceFor } from '../reference/playbooks'
import { claimUnique, designKey, wantsSameDesign, rotateBriefColour, type DesignRegistry } from '../build-spec/design-registry'
import { billRunReminder, buildModelPrompt, normalizeModel, usefulMetrics, validateModel } from './model'
import { planApp } from './plan'
import { renderApp } from './render'
import type { AppModel, AppSpec, OwnerFacts } from './types'

export interface AppGenerateInput { prompt: string; seed: string; facts?: OwnerFacts; directionId?: string | null; avoid?: string[] }
export type AppGenerateResult =
  | { ok: true; text: string; spec: AppSpec; model: AppModel; usage: { inputTokens: number; outputTokens: number }; notes: string[]; paths: string[] }
  | { ok: false; reason: string; usage: { inputTokens: number; outputTokens: number } }

import { isIndianPrompt } from '../build-spec/locale'

export async function generateApp(input: AppGenerateInput, deps: { writeModel: ModelCall; designs?: DesignRegistry | null; checkText?: boolean }): Promise<AppGenerateResult> {
  const startedAt = Date.now()
  const usage = { inputTokens: 0, outputTokens: 0 }
  const notes: string[] = []
  let spec: AppSpec
  // The model reads the whole brief and chooses the shape (a keyword count let "invoice" and "GST" outweigh "job cards" and dropped the
  // job board). It also lists what this kind of app cannot do, so the owner is told. The keyword result stays as the fallback. This runs
  // first: when no shape fits, the build leaves for the free-form path before a design is claimed.
  const facts = input.facts ?? parseFactsFromPrompt(input.prompt)
  const shape = await chooseShape(stripFactsSuffix(input.prompt), deps.writeModel, r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens }, APP_LIMITS, facts, specFitCheckEnabled())
  if (!shape.fits) return { ok: false, reason: NOT_A_RECORD_APP, usage }
  try {
    const lookBrief = input.directionId ? null : await askLookBrief(stripFactsSuffix(input.prompt) + lookGuidanceFor(input.prompt), 'app', deps.writeModel, r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens })
    if (!lookBrief && !input.directionId) notes.push('look: kept the keyword choice')
    // THE RULE: a design that exists is never built again unless the user asked for exactly that.
    const sameOnPurpose = Boolean(input.directionId) || wantsSameDesign(input.prompt)
    // Colour rotates per industry: of the families that all suit this business, take the one recent builds have used least.
    const rotatedLook = lookBrief && !sameOnPurpose ? await rotateBriefColour(lookBrief, deps.designs, input.seed) : lookBrief
    const picked = await claimUnique({
      seed: input.seed, registry: sameOnPurpose ? null : deps.designs, owner: input.seed, industry: rotatedLook?.industry, family: rotatedLook?.palette,
      build: seed => {
        const art = rotatedLook ? drawLook(rotatedLook, seed, 'app', { named: true, avoid: input.avoid }) : null
        return planApp(input.prompt, { seed, facts, directionId: art?.directionId ?? input.directionId, avoid: input.avoid, look: art?.look })
      },
      keyOf: s => designKey({ directionId: s.direction.id, look: s.look, layout: Object.values(s.layout).join('.') }),
      directionOf: s => s.direction.id,
    })
    if (!picked.unique) notes.push('design: every draw was already taken, the last one was used')
    spec = picked.value
  } catch (e) { return { ok: false, reason: 'plan: ' + String(e), usage } }
  if (spec.brief.note) notes.push(spec.brief.note)

  if (shape.chosen) {
    spec.brief = { ...shape.brief }
    spec.blueprint = shape.brief.intent
  } else notes.push('shape: kept the keyword choice')

  const { system, user } = buildModelPrompt({ ...spec.brief }, stripFactsSuffix(input.prompt))
  const billsMissing = billRunReminder(input.prompt)
  const asked = await askForJson<AppModel>({ scrub: scrubClaims,
    call: deps.writeModel, system, user, attempts: 2,
    onUsage: r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens },
    validate: v => { const m = normalizeModel(v); return [...validateModel(m), ...billsMissing(m)] },
  })
  if (!asked.ok) return { ok: false, reason: 'model: ' + asked.problems.slice(0, 12).map(p => '- ' + p).join('\n'), usage }
  let model = normalizeModel(asked.value)
  if (deps.checkText && Date.now() - startedAt < 90000) {
    const checked = await checkAppText(model, input.prompt, { write: deps.writeModel, validate: m => validateModel(normalizeModel(m)), onUsage: r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens } })
    model = checked.model
    notes.push(...checked.notes)
  }

  if (slopGateEnabled()) {
    // Only prose is touched: the tagline, the home sentence and what each list is for. Names, fields and sample rows keep their meaning.
    const gated = await slopGate(model, { call: deps.writeModel, brief: stripFactsSuffix(input.prompt), onUsage: r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens }, allow: p => p[0] === 'tagline' || p[0] === 'homeIntro' || (p[0] === 'entities' && p[2] === 'blurb') })
    if (validateModel(normalizeModel(gated.value)).length === 0) { model = normalizeModel(gated.value); notes.push(...gated.report.notes) } else notes.push('anti-slop: the cleaned text broke a model rule, so the original was kept')
  }
  model = { ...model, metrics: usefulMetrics(model) }
  let files: Record<string, string>
  try { files = renderApp(spec, model, isIndianPrompt(input.prompt) ? '₹' : '$').files } catch (e) { return { ok: false, reason: 'render: ' + String(e), usage } }
  files = withLaunchPack('webapp', files, { name: model.appName, prompt: input.prompt, email: facts.email, phone: facts.phone, city: facts.city, plan: summaryFromApp('webapp', spec, model, input.prompt, { notBuilt: spec.brief.notBuilt }) })
  const order = Object.keys(files).sort((a, b) => (a === 'src/App.tsx' ? 1 : 0) - (b === 'src/App.tsx' ? 1 : 0))
  const text = order.map(p => '[progress: Wrote ' + p + ']\n<file path="' + p + '">\n' + files[p] + '\n</file>\n').join('')
  return { ok: true, text, spec, model, usage, notes, paths: order }
}
