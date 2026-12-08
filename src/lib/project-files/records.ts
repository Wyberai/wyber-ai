// Gathers what the 23 project files are written from. Server only. The caller must already have checked that this
// person may see the project: this reads with whatever access the given client has.

import type { ProjectRecords } from './build'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

interface ProjectRow {
  id: string
  user_id: string
  name?: string | null
  files?: ProjectRecords['files'] | null
  knowledge?: string | null
  memory_summary?: string | null
  published_url?: string | null
  is_public?: boolean | null
  project_type?: string | null
}

/** A table that cannot be read gives null, so a file can say "not read" instead of "nothing". */
async function rows<T>(run: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[] | null> {
  try {
    const { data, error } = await run()
    return error ? null : ((data ?? []) as T[])
  } catch { return null }
}

export async function loadProjectRecords(db: Db, project: ProjectRow): Promise<ProjectRecords> {
  const [messages, points, builds, errors] = await Promise.all([
    rows<{ role: string; content: string | null; files_changed: string[] | null; created_at: string }>(() =>
      db.from('project_messages').select('role, content, files_changed, created_at').eq('project_id', project.id).order('created_at', { ascending: false }).limit(200)),
    rows<{ label: string | null; created_at: string }>(() =>
      db.from('project_snapshots').select('label, created_at').eq('project_id', project.id).order('created_at', { ascending: false }).limit(30)),
    rows<{ stage: string; model_id: string; created_at: string }>(() =>
      db.from('generation_usage_log').select('stage, model_id, created_at').eq('project_id', project.id).order('created_at', { ascending: false }).limit(60)),
    // Error reports are kept as the owner's notifications.
    rows<{ payload: { message?: string; count?: number } | null; created_at: string }>(() =>
      db.from('notifications').select('payload, created_at').eq('user_id', project.user_id).eq('type', 'app_error').filter('payload->>projectId', 'eq', project.id).order('created_at', { ascending: false }).limit(30)),
  ])

  const oldestFirst = (messages ?? []).slice().reverse()
  const requests: ProjectRecords['requests'] = []
  const changes: ProjectRecords['changes'] = []
  let asked = ''
  for (const m of oldestFirst) {
    if (m.role === 'user') {
      asked = String(m.content ?? '')
      if (asked.trim()) requests.push({ at: m.created_at, text: asked })
    } else if (m.files_changed?.length) changes.push({ at: m.created_at, asked, files: m.files_changed.map(String) })
  }

  return {
    name: String(project.name ?? ''),
    mobile: project.project_type === 'mobile',
    files: project.files ?? {},
    knowledge: String(project.knowledge ?? ''),
    memory: String(project.memory_summary ?? ''),
    publishedUrl: project.is_public ? project.published_url ?? null : null,
    requests,
    changes,
    restorePoints: (points ?? []).slice().reverse().map(p => ({ at: p.created_at, label: String(p.label ?? '') })),
    builds: (builds ?? []).slice().reverse().map(b => ({ at: b.created_at, stage: b.stage, model: b.model_id })),
    errors: errors === null ? null : errors.slice().reverse().map(e => ({ at: e.created_at, message: String(e.payload?.message ?? 'Unnamed error'), count: Number(e.payload?.count ?? 1) })),
  }
}
