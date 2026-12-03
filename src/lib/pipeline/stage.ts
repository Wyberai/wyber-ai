// One stage runner for every project type. The four spec builders used to each carry their own copy of "race a timer, and on any trouble
// drop to the free-form build". The free-form build skips the checks and the launch pack, so every timeout cost the person the product's
// main promise. A stage now gets a real time budget and one more try before anything falls back, and says plainly what happened.
//
// PIPELINE_V2=on (default off): the longer budget and the retry. Off, a stage runs once with its old timeout, exactly as before.

export const pipelineV2 = (): boolean => process.env.PIPELINE_V2 === 'on'

/** The whole plan build may take this long. The route allows 800 seconds in total, so the free-form build and the save still fit. */
export const BUILD_BUDGET_MS = 540_000

export interface StageTrace { label: string; attempt: number; ms: number; ok: boolean; why?: string }

export interface StageOptions<T> {
  /** The old per-type limit. Used as is when PIPELINE_V2 is off. */
  legacyTimeoutMs: number
  /** Decides whether a result is good enough to keep. Default: always. */
  isOk?: (r: T) => boolean
  /** Why a not-ok result was not ok, for the log. */
  whyNot?: (r: T) => string
  onTrace?: (t: StageTrace) => void
  /** Time left in the overall budget. Default: the full budget. */
  remainingMs?: () => number
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([p, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} exceeded ${ms}ms`)), ms) })]).finally(() => { if (timer) clearTimeout(timer) })
}

/**
 * Runs one stage. Off: once, with the legacy limit, and a failure is thrown or returned as before. On: up to two tries inside the overall budget;
 * a thrown error or a not-ok result on the first try is retried once, and the last result (or error) is what the caller sees.
 */
export async function runStage<T>(label: string, run: () => Promise<T>, o: StageOptions<T>): Promise<T> {
  const trace = (t: StageTrace) => { try { o.onTrace?.(t) } catch { /* tracing never breaks a build */ } }
  if (!pipelineV2()) return withTimeout(run(), o.legacyTimeoutMs, label)
  const budget = o.remainingMs ?? (() => BUILD_BUDGET_MS)
  let lastErr: unknown
  let last: T | undefined
  let have = false
  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = budget()
    // The second try only starts when there is time for a real one.
    if (attempt === 2 && left < 90_000) break
    const started = Date.now()
    try {
      const r = await withTimeout(run(), attempt === 1 ? Math.min(left, BUILD_BUDGET_MS * 0.6) : left, label)
      last = r; have = true; lastErr = undefined
      const good = o.isOk ? o.isOk(r) : true
      trace({ label, attempt, ms: Date.now() - started, ok: good, why: good ? undefined : o.whyNot?.(r) })
      if (good) return r
    } catch (e) {
      lastErr = e
      trace({ label, attempt, ms: Date.now() - started, ok: false, why: e instanceof Error ? e.message : String(e) })
    }
  }
  if (have) return last as T
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}
