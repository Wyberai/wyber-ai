import type { EvalCase } from './eval-cases'
import { NEUTRAL_KIND } from './kinds'

export interface Answer { kind: string; fallback?: string; ms?: number; inputTokens?: number; outputTokens?: number }

/** "Unrelated" is the failure users notice: wrong AND not the harmless neutral kind (an event site for a grocer). */
export function scoreCases(cases: EvalCase[], answers: Answer[]) {
  const rows = cases.map(([type, prompt, accepted], i) => {
    const a = answers[i]
    const ok = accepted.split('|').includes(a.kind)
    return { type, prompt, accepted, got: a.kind, ok, unrelated: !ok && a.kind !== NEUTRAL_KIND[type] }
  })
  const perType = [...new Set(rows.map(r => r.type))].map(type => {
    const mine = rows.filter(r => r.type === type)
    const right = mine.filter(r => r.ok).length
    return { type, right, of: mine.length, rate: right / mine.length, unrelated: mine.filter(r => r.unrelated).length }
  })
  const unrelated = rows.filter(r => r.unrelated).map(r => `${r.type}: ${r.prompt.slice(0, 70)} -> ${r.got}`)
  const ms = answers.map(a => a.ms).filter((x): x is number => x !== undefined).sort((a, b) => a - b)
  const lines = [
    ...perType.map(t => `${t.type.padEnd(8)} ${t.right}/${t.of} right (${Math.round(t.rate * 100)}%), ${t.unrelated} unrelated`),
    ...(ms.length ? [`time: median ${ms[Math.floor(ms.length / 2)]} ms, slowest ${ms[ms.length - 1]} ms`, `tokens: ${answers.reduce((n, a) => n + (a.inputTokens ?? 0), 0)} in, ${answers.reduce((n, a) => n + (a.outputTokens ?? 0), 0)} out; fallbacks: ${answers.filter(a => a.fallback).length}`] : []),
    ...rows.filter(r => !r.ok).map(r => `  MISS ${r.type}: "${r.prompt.slice(0, 70)}" wanted ${r.accepted}, got ${r.got}`),
  ]
  return { total: rows.length, perType, unrelated, table: lines.join('\n') }
}
