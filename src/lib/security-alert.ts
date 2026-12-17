// What the warning beside Publish has to say.

export type SecurityProblem = { kind: 'key'; files: string[] } | { kind: 'data' }

export function securityProblems(exposed: { file: string }[], criticalInLatestScan: number): SecurityProblem[] {
  const out: SecurityProblem[] = []
  if (exposed.length) out.push({ kind: 'key', files: [...new Set(exposed.map(f => f.file))].slice(0, 4) })
  if (criticalInLatestScan > 0) out.push({ kind: 'data' })
  return out
}
