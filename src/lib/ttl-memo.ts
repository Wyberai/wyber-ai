// A small per-server-instance memory cache for hot public pages: a burst of visits to one address shares one load.
// Only successful loads are kept (a "missing" or "unreachable" answer is never remembered, so publishing and recovery
// show up on the next visit), entries expire after a few seconds, and the map holds a bounded number of them.
export interface TtlMemo<T> { get(key: string, load: () => Promise<T>): Promise<T>; size(): number; clear(): void }

export function createTtlMemo<T>(opts: { ttlMs: number; max: number; keep: (value: T) => boolean; now?: () => number; enabled?: boolean }): TtlMemo<T> {
  const now = opts.now ?? Date.now
  const done = new Map<string, { value: T; at: number }>()
  const inflight = new Map<string, Promise<T>>()
  return {
    async get(key, load) {
      if (opts.enabled === false) return load()
      const hit = done.get(key)
      if (hit && now() - hit.at < opts.ttlMs) return hit.value
      if (hit) done.delete(key)
      const pending = inflight.get(key)
      if (pending) return pending
      const p = load().then(value => {
        if (opts.keep(value)) {
          done.set(key, { value, at: now() })
          while (done.size > opts.max) done.delete(done.keys().next().value as string)
        }
        return value
      }).finally(() => { inflight.delete(key) })
      inflight.set(key, p)
      return p
    },
    size: () => done.size,
    clear: () => { done.clear(); inflight.clear() },
  }
}
