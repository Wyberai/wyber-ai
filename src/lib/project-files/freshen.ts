// The copies of the project files saved at the first build go out of date: they were written before the download adds its
// package list and run commands. On the way out (download, GitHub), a copy WyberAi wrote is replaced by one written now.
// What only the first build knew (its plan and description) is carried over, because only the saved copy has it.

/** The opening lines of the files we write. A file that starts otherwise is the person's own and is never replaced. */
const OURS = /^#[^\n]*\n\n_(?:Written by WyberAi|For any AI tool|Only the boxes WyberAi)|^# (?:Settings this project reads|The code reads no settings)/
const PLANNED = 'Planned by WyberAi'
/** The one-line description the first build wrote. It is kept while today's copy has nothing better than the first request. */
const ABOUT = /## What it is(?: for)?\n[\s\S]*?(?=\n## |$)/
const NOTHING_BETTER = /The first request was|You first asked for|Not written yet/

export function freshenDoc(saved: string | undefined, fresh: string): string {
  if (saved === undefined) return fresh
  const old = saved.replace(/\r\n/g, '\n')
  if (!OURS.test(old)) return saved
  if (old.includes(PLANNED)) return saved
  const about = old.match(ABOUT)?.[0]
  const now = fresh.match(ABOUT)?.[0]
  return about && now && NOTHING_BETTER.test(now) && !NOTHING_BETTER.test(about) ? fresh.replace(ABOUT, () => about) : fresh
}
