// Filler check for planned web app, SaaS and mobile builds (same BUILD_CHECKS switch as the website checks).
// Only words a person reads are looked at and rewritten: names, introductions and labels. Ids, choices and sample rows are
// left alone, because other parts of the app point at them. Filler never stops a build; it is rewritten once, and what is
// still there afterwards is recorded.

import { askForJson } from '../build-spec/ask'
import { stripFactsSuffix } from '../build-spec/facts'
import type { ModelCall, ModelReply } from '../build-spec/types'
import type { AppModel } from '../app-spec/types'
import { fillerIn } from './copy-check'
import { MAX_PROMPT } from './plan-check'

export interface AppLine { path: string; text: string; set: (model: AppModel, text: string) => void }

export function appProse(model: AppModel): AppLine[] {
  const out: AppLine[] = []
  const add = (path: string, text: unknown, set: AppLine['set']) => { if (typeof text === 'string' && text.trim()) out.push({ path, text, set }) }
  add('appName', model.appName, (m, t) => { m.appName = t })
  add('tagline', model.tagline, (m, t) => { m.tagline = t })
  add('homeIntro', model.homeIntro, (m, t) => { m.homeIntro = t })
  model.entities?.forEach((e, i) => {
    add(`entities[${i}].label`, e.label, (m, t) => { m.entities[i].label = t })
    add(`entities[${i}].singular`, e.singular, (m, t) => { m.entities[i].singular = t })
    add(`entities[${i}].blurb`, e.blurb, (m, t) => { m.entities[i].blurb = t })
    e.fields?.forEach((f, j) => add(`entities[${i}].fields[${j}].label`, f.label, (m, t) => { m.entities[i].fields[j].label = t }))
  })
  model.metrics?.forEach((metric, i) => add(`metrics[${i}].label`, metric.label, (m, t) => { m.metrics[i].label = t }))
  return out
}

export function appFiller(model: AppModel, prompt: string): { path: string; found: string; what: string }[] {
  return appProse(model).flatMap(line => fillerIn(line.text, prompt).map(f => ({ path: line.path, ...f })))
}

export async function checkAppText(
  model: AppModel,
  prompt: string,
  deps: { write: ModelCall; validate: (model: AppModel) => string[]; onUsage?: (r: ModelReply) => void },
): Promise<{ model: AppModel; notes: string[] }> {
  const asked = stripFactsSuffix(prompt)
  const first = appFiller(model, asked)
  if (!first.length) return { model, notes: ['text check: passed'] }

  const failing = [...new Set(first.map(p => p.path))]
  const notes = [`text check: found ${first.map(p => `${p.path} (${p.what}: ${p.found})`).join('; ').slice(0, 800)}`]
  const lines = new Map(appProse(model).map(l => [l.path, l]))
  type Reply = { fixes: Record<string, string> }
  const rewrite = await askForJson<Reply>({
    call: deps.write, attempts: 1, timeoutMs: 30000, onUsage: deps.onUsage,
    system: 'You rewrite only the app texts listed, removing the stated problem. Plain, short, specific words; no exclamation marks, no emoji, no invented numbers or proof. Keep each about the same length. Return ONE JSON object: {"fixes": {"<line id>": "<new text>"}}.',
    user: `The app is for: ${asked.slice(0, MAX_PROMPT)}\n\nTexts to rewrite:\n${failing.map(path => `${path}\n  now: ${lines.get(path)!.text}\n  problem: ${first.filter(p => p.path === path).map(p => `${p.what}: ${p.found}`).join('; ')}`).join('\n')}`,
    validate: v => ((v as Partial<Reply> | null)?.fixes && typeof (v as Reply).fixes === 'object' ? [] : ['fixes must be an object']),
  })

  let current = model
  if (rewrite.ok) {
    const already = new Set(deps.validate(model))
    for (const path of failing) {
      const text = rewrite.value.fixes[path]
      if (typeof text !== 'string' || !text.trim()) continue
      const next = structuredClone(current)
      lines.get(path)!.set(next, text.trim())
      // A rewrite is taken only if the app's own rules still pass.
      if (deps.validate(next).every(issue => already.has(issue))) current = next
    }
  }

  // Looked at again, the same way: only what passes now is called fixed.
  const still = new Set(appFiller(current, asked).map(p => p.path))
  const fixed = failing.filter(path => !still.has(path))
  if (fixed.length) notes.push(`text check: fixed ${fixed.length} of ${failing.length} (${fixed.join(', ')})`)
  if (still.size) notes.push(`text check: filler remains in ${[...still].join(', ')}`)
  return { model: current, notes }
}
