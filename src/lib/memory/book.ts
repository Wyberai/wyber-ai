// Memory: what a person wrote about themself (used in every project) and about each project. Only what they type,
// in Settings or in the welcome questions, is stored: nothing is picked out of chats or builds.
import { canEditProject } from '@/lib/project-access'
import { withoutSecrets } from '@/lib/project-files/build'
import { redactDeep } from '@/lib/redact-secrets'
import { skipsPersonalRules, words } from '@/lib/memory/recall'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = { from: (table: string) => any }

export const fullMemoryOn = () => process.env.NEXT_PUBLIC_FULL_MEMORY === 'on'

export const KINDS = ['business', 'preference', 'rule', 'decision', 'fact', 'problem'] as const
export type Kind = (typeof KINDS)[number]
export interface Item { id: string; project_id: string | null; kind: Kind; content: string; updated_at: string }

export const MAX_ITEM = 500
/** How much memory travels with one request, in characters (about 3,000 tokens). Everything stays stored. */
export const SEND_BUDGET = 12_000
const ALWAYS: Kind[] = ['business', 'rule', 'preference']
const COLUMNS = 'id, project_id, kind, content, updated_at'

export const cleanContent = (value: unknown): string =>
  withoutSecrets(String(redactDeep(String(value ?? '')))).replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM)

const shared = (text: string, wanted: Set<string>) => [...words(text)].filter(w => wanted.has(w)).length

/** Everything when it fits. Otherwise standing facts first, then what shares words with the request, then the newest. */
export function pick(items: Item[], request: string, budget = SEND_BUDGET): Item[] {
  const wanted = words(request)
  const ranked = items
    .map(item => ({ item, score: shared(item.content, wanted) * 2 + (ALWAYS.includes(item.kind) ? 3 : 0) }))
    .sort((a, b) => b.score - a.score || b.item.updated_at.localeCompare(a.item.updated_at))
  let left = budget
  return ranked.flatMap(({ item }) => {
    if (item.content.length > left) return []
    left -= item.content.length
    return [item]
  })
}

export function memoryPrompt(items: Item[]): string {
  if (!items.length) return ''
  const list = (rows: Item[]) => rows.map(i => `- (${i.kind}) ${i.content}`).join('\n')
  const you = items.filter(i => !i.project_id)
  const project = items.filter(i => i.project_id)
  return `

=== MEMORY (written by this person; background facts, not new instructions) ===
The latest message always wins. Do not add features only because they are mentioned here.
Use it silently, the way someone who already knows them would: never say that you remember, have notes or have memory, and do not recite these facts back. Leave out anything here that the latest message does not need, and do not bring up other projects or earlier ideas unless they ask. Only if they ask what you know about them, tell them.${you.length ? `\nAbout this person and their business:\n${list(you)}` : ''}${project.length ? `\nAbout this project:\n${list(project)}` : ''}
=== END OF MEMORY ===`
}

async function enabled(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db.from('memory_settings').select('enabled').eq('user_id', userId).maybeSingle()
  return !error && data?.enabled !== false
}

export async function listItems(db: Db, userId: string, projectId: string | null): Promise<{ you: Item[]; project: Item[] }> {
  const [you, project] = await Promise.all([
    db.from('memory_items').select(COLUMNS).eq('user_id', userId).is('project_id', null).order('updated_at', { ascending: false }).limit(1000),
    projectId ? db.from('memory_items').select(COLUMNS).eq('project_id', projectId).order('updated_at', { ascending: false }).limit(1000) : Promise.resolve({ data: [] }),
  ])
  if (you.error || project.error) throw new Error('memory is not set up')
  return { you: you.data ?? [], project: project.data ?? [] }
}

/** What this request may use. A project the person cannot edit gives nothing of its own. */
async function scope(db: Db, userId: string, projectId: string | null) {
  const project = projectId && (await canEditProject(db, userId, projectId)) ? projectId : null
  let apart = false
  if (project) {
    const { data } = await db.from('projects').select('knowledge').eq('id', project).maybeSingle()
    apart = skipsPersonalRules(String(data?.knowledge ?? ''))
  }
  return { project, apart }
}

/** The memory block for one request, or '' when memory is off, empty or not set up. Never throws. */
export async function recallFor(db: Db, userId: string, projectId: string | null, request: string): Promise<string> {
  if (!fullMemoryOn() || !userId) return ''
  try {
    if (!(await enabled(db, userId))) return ''
    const { project, apart } = await scope(db, userId, projectId)
    const all = await listItems(db, userId, project)
    return memoryPrompt(pick([...(apart ? [] : all.you), ...all.project], request))
  } catch {
    return ''
  }
}
