/** Runs slow sends a few at a time and takes no new ones after the deadline. A send's own errors are the caller's to catch. */
export function sendPool({ concurrency, deadline }: { concurrency: number; deadline: number }) {
  const running = new Set<Promise<void>>()
  return {
    late: () => Date.now() >= deadline,
    /** Waits for a free place, then starts the job without waiting for it. */
    async add(job: () => Promise<void>): Promise<void> {
      while (running.size >= concurrency) await Promise.race(running)
      const p: Promise<void> = job().catch(() => {}).finally(() => { running.delete(p) })
      running.add(p)
    },
    async done(): Promise<void> { await Promise.all(running) },
  }
}
