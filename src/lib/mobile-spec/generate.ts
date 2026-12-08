import { scrubClaims } from '../build-spec/claims'
import { checkAppText } from '../build-checks/app-text-check'
import { askForJson } from '../build-spec/ask'
import { parseFactsFromPrompt, stripFactsSuffix } from '../build-spec/facts'
import type { ModelCall } from '../build-spec/types'
import { billRunReminder, buildModelPrompt, normalizeModel, validateModel } from '../app-spec/model'
import type { AppIntentBrief } from '../app-spec/intents'
import { chooseShape, specFitCheckEnabled, NOT_A_RECORD_APP } from '../app-spec/choose'
import { APP_LIMITS } from '../app-spec/intents'
import type { AppModel, OwnerFacts } from '../app-spec/types'
import { planMobile, type MobileSpec } from './plan'
import { buildMobileClassifierSystem, getMobileDirectionById } from '../mobile-directions'
import { lookGuidanceFor } from '../reference/playbooks'
import { referencePlaybookEnabled } from '../reference/playbooks'
import { slopGate, slopGateEnabled } from '../pipeline/slop-gate'
import { withLaunchPack, summaryFromApp } from '../launch-pack'

import { claimUnique, designKey, wantsSameDesign, type DesignRegistry } from '../build-spec/design-registry'
import { renderMobileApp, type MobileCloud } from './render'
import { makeImmersive } from '../immersive-build'

export interface MobileGenerateInput { prompt: string; seed: string; facts?: OwnerFacts; directionId?: string | null
  /** Set when the app backend is switched on (MOBILE_BACKEND) and the project is known: the app gets sign-in, cloud-saved data, push, links and integrations. */
  cloud?: MobileCloud }
export type MobileGenerateResult =
  | { ok: true; text: string; spec: MobileSpec; model: AppModel; usage: { inputTokens: number; outputTokens: number }; notes: string[]; paths: string[] }
  | { ok: false; reason: string; usage: { inputTokens: number; outputTokens: number } }

import { isIndianPrompt } from '../build-spec/locale'

/** The web app's model prompt, reworded for a phone: short labels, records stay on the phone. The model still writes data only, never code. */
export function buildMobileModelPrompt(brief: AppIntentBrief, businessPrompt: string, cloud = false): { system: string; user: string } {
  const p = buildModelPrompt(brief, businessPrompt)
  return {
    system: p.system.replace('small business web app', 'small business mobile app (Android and iOS)'),
    user: p.user + '\nThis is a phone app. Keep labels short (they sit on a small screen), keep a row to a title, one or two details and a status, and write homeIntro so it says ' + (cloud ? 'the records are saved to the account and also kept on this phone, so they work with no signal' : 'the records stay on this phone') + '. Do not mention a computer, a browser or a website.',
  }
}

/** The parts of a phone layout that make two apps look alike. */
export const mobileLayoutKey = (s: MobileSpec): string => [s.layout.structure, s.layout.rows, s.layout.density, s.layout.add, s.layout.titles].join('.')

/** The mobile art director: which of the phone design directions fits this business, chosen by the model with the category playbook in view. */
export async function askMobileDirection(prompt: string, call: ModelCall, onUsage: (r: { inputTokens: number; outputTokens: number }) => void): Promise<string | null> {
  const asked = await askForJson<{ id: string }>({
    call, attempts: 1, timeoutMs: 20_000, onUsage: r => onUsage(r),
    system: buildMobileClassifierSystem(),
    user: prompt.slice(0, 1500) + lookGuidanceFor(prompt),
    validate: v => (getMobileDirectionById((v as { id?: string } | null)?.id) ? [] : ['id must be one of the listed direction ids']),
  })
  return asked.ok ? asked.value.id : null
}

export async function generateMobileApp(input: MobileGenerateInput, deps: { writeModel: ModelCall; checkText?: boolean; designs?: DesignRegistry | null }): Promise<MobileGenerateResult> {
  const startedAt = Date.now()
  const usage = { inputTokens: 0, outputTokens: 0 }
  const notes: string[] = []
  const facts = input.facts ?? parseFactsFromPrompt(input.prompt)
  // The model reads the whole brief to choose what the app is for, and says what a phone app built here cannot do (see app-spec/choose).
  // It runs first: when no shape fits, the build leaves for the free-form path.
  const shape = await chooseShape(stripFactsSuffix(input.prompt), deps.writeModel, r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens }, APP_LIMITS, facts, specFitCheckEnabled())
  if (!shape.fits) return { ok: false, reason: NOT_A_RECORD_APP, usage }
  let spec: MobileSpec
  try {
    // THE RULE (24 Nov 2026): a design that exists is never built again unless the user asked for exactly that. Draw with new seeds until one is free.
    const sameOnPurpose = Boolean(input.directionId) || wantsSameDesign(input.prompt)
    // The art director chooses the direction (with the category playbook in view); a direction the person chose always wins.
    const suggestedDirectionId = !input.directionId && referencePlaybookEnabled() ? await askMobileDirection(stripFactsSuffix(input.prompt), deps.writeModel, r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens }) : null
    if (suggestedDirectionId) notes.push('look: art director chose ' + suggestedDirectionId)
    const picked = await claimUnique({
      seed: input.seed, registry: sameOnPurpose ? null : deps.designs, owner: input.seed,
      build: seed => planMobile(stripFactsSuffix(input.prompt), { seed, facts, directionId: input.directionId, suggestedDirectionId }),
      keyOf: s => designKey({ directionId: s.direction.id, layout: mobileLayoutKey(s) }),
      directionOf: s => s.direction.id,
    })
    if (!picked.unique) notes.push('design: every draw was already taken, the last one was used')
    if (picked.attempts > 1) notes.push('design: drew ' + picked.attempts + ' times to get one nobody has')
    spec = picked.value
  } catch (e) { return { ok: false, reason: 'plan: ' + String(e), usage } }
  if (spec.brief.note) notes.push(spec.brief.note)

  if (shape.chosen) spec.brief = shape.brief
  else notes.push('shape: kept the keyword choice')

  const { system, user } = buildMobileModelPrompt(spec.brief, stripFactsSuffix(input.prompt), Boolean(input.cloud))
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
    const gated = await slopGate(model, { call: deps.writeModel, brief: stripFactsSuffix(input.prompt), onUsage: r => { usage.inputTokens += r.inputTokens; usage.outputTokens += r.outputTokens }, allow: p => p[0] === 'tagline' || p[0] === 'homeIntro' || (p[0] === 'entities' && p[2] === 'blurb') })
    if (validateModel(normalizeModel(gated.value)).length === 0) { model = normalizeModel(gated.value); notes.push(...gated.report.notes) } else notes.push('anti-slop: the cleaned text broke a model rule, so the original was kept')
  }
  let files: Record<string, string>
  try { files = makeImmersive(renderMobileApp(spec, model, isIndianPrompt(input.prompt) ? '₹' : '$', { name: facts.name, email: facts.email }, input.cloud).files, input.prompt, 'mobile', model.appName) } catch (e) { return { ok: false, reason: 'render: ' + String(e), usage } }
  files = withLaunchPack('mobile', files, { name: model.appName, prompt: input.prompt, email: facts.email, phone: facts.phone, city: facts.city, plan: summaryFromApp('mobile', spec, model, input.prompt, { notBuilt: spec.brief.notBuilt }) })
  const order = Object.keys(files).sort((a, b) => (a === 'App.tsx' ? 1 : 0) - (b === 'App.tsx' ? 1 : 0))
  const text = order.map(p => '[progress: Wrote ' + p + ']\n<file path="' + p + '">\n' + files[p] + '\n</file>\n').join('')
  return { ok: true, text, spec, model, usage, notes, paths: order }
}
