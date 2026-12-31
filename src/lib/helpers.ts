// Runs checks side by side and puts each answer in plain words. One failing or slow helper never holds back another's report.

export interface Helper { name: string; call: () => Promise<Response> }

export function said(ok: boolean, data: Record<string, unknown>): string {
  if (typeof data.error === 'string') return data.error
  if (!ok) return 'This check did not finish.'
  // An empty list from a scan that saw nothing is not a clean result.
  if (data.reachable === false) return 'Not checked: the database could not be seen. Check its connection.'
  if (Array.isArray(data.missing)) return data.missing.length ? 'Not done yet: ' + data.missing.join('; ') : 'Everything asked for is there.'
  if (typeof data.found === 'string') return data.found
  if (Array.isArray(data.findings)) {
    const bad = (data.findings as { severity?: string }[]).filter(f => f.severity === 'critical').length
    return bad ? `${bad} serious problem${bad === 1 ? '' : 's'}. Open the Security panel.` : 'No serious problems found.'
  }
  return 'This check did not finish.'
}

export async function helperReports(helpers: Helper[], report: (name: string, words: string) => void): Promise<void> {
  await Promise.all(helpers.map(async h => {
    try {
      const res = await h.call()
      report(h.name, said(res.ok, await res.json().catch(() => ({}))))
    } catch {
      report(h.name, 'Could not reach the server.')
    }
  }))
}
