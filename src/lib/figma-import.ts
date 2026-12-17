// Turning a Figma file into code: ask Figma for the file with the person's token, then ask the AI to write the component.
// Every way this can go wrong has its own plain sentence, and a step that did not work is never reported as a success.

export type FigmaResult =
  | { ok: true; fileName: string; code: string; pages: { name: string; id: string }[] }
  | { ok: false; status: number; error: string }

type Fetcher = typeof fetch

const FIGMA_TIMEOUT_MS = 20_000
const AI_TIMEOUT_MS = 55_000

/** What Figma's answer means for the person, in plain words. */
export function figmaMessage(status: number): string {
  if (status === 401) return 'Figma did not accept that token. Make a new personal access token in Figma (Settings, Security) and paste it again.'
  if (status === 403) return 'Figma accepted the token but it cannot open that file. Use a token from an account that can view it.'
  if (status === 404) return 'Figma could not find that file. Check the link, and that the file has not been deleted.'
  if (status === 429) return 'Figma is limiting requests right now. Wait a minute and try again.'
  if (status === 0 || status >= 500) return 'Figma is not answering right now. Nothing was changed. Try again in a few minutes.'
  return 'Figma did not accept that request. Check the link and the token.'
}

export async function importFromFigma(opts: {
  fileKey: string
  token: string
  /** Asks the AI. Returns the text, or says why it could not. */
  write: (fileName: string, structure: string) => Promise<{ ok: true; text: string } | { ok: false; status: number }>
  fetchFigma?: Fetcher
}): Promise<FigmaResult> {
  const doFetch = opts.fetchFigma ?? fetch
  let res: Response
  try {
    res = await doFetch(`https://api.figma.com/v1/files/${encodeURIComponent(opts.fileKey)}`, { headers: { 'X-Figma-Token': opts.token }, signal: AbortSignal.timeout(FIGMA_TIMEOUT_MS), redirect: 'error' })
  } catch {
    return { ok: false, status: 502, error: figmaMessage(0) }
  }
  if (!res.ok) return { ok: false, status: res.status === 401 || res.status === 403 || res.status === 404 ? 400 : res.status === 429 ? 429 : 502, error: figmaMessage(res.status) }

  const data = (await res.json().catch(() => null)) as { name?: string; document?: { children?: { name?: string; id?: string }[] } } | null
  if (!data || typeof data !== 'object') return { ok: false, status: 502, error: 'Figma sent something we could not read. Try again in a few minutes.' }
  const fileName = data.name || 'Figma Import'
  const pages = data.document?.children ?? []
  if (!pages.length) return { ok: false, status: 400, error: 'That Figma file has no pages to convert.' }

  const written = await opts.write(fileName, JSON.stringify(pages[0] ?? {}, null, 2).slice(0, 8000)).catch(() => ({ ok: false as const, status: 0 }))
  if (!written.ok || !written.text.trim()) return { ok: false, status: 502, error: 'The design was read but turning it into code did not work this time. Nothing was changed. Try again.' }
  return { ok: true, fileName, code: written.text, pages: pages.map(p => ({ name: String(p.name ?? ''), id: String(p.id ?? '') })) }
}

export const FIGMA_AI_TIMEOUT_MS = AI_TIMEOUT_MS
