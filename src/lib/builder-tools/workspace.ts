// Lets the builder look before and after it changes something: read a file, search the project, and check that the project still
// builds. Off unless BUILDER_READ_TOOLS=on. The workspace is a copy in memory that follows the builder's own writes and edits, so
// what it reads and checks is what the person will get. Nothing here writes to the project.
import { applyEdits } from '@/lib/patch-applier'
import { missingComponents } from './missing-names'
import { typeFaults } from './type-check'

export const builderReadToolsOn = () => process.env.BUILDER_READ_TOOLS === 'on'

export const MAX_READ_CHARS = 24_000
export const MAX_MATCHES = 40
/** Turns spent only looking do not use up the turns for writing, up to this many. */
export const MAX_LOOK_TURNS = 4

export type Bundler = (files: Record<string, string>) => Promise<{ error?: string }>
export interface ToolOutcome { content: string; isError?: boolean }

const LOOK_TOOLS = new Set(['read_file', 'search_files', 'check_project', 'read_page', 'read_app_errors', 'read_database', 'use_connected_tool', 'read_other_project'])
export const isLookTool = (name: string) => LOOK_TOOLS.has(name)

export const LOOK_TOOL_DEFS = [
  {
    name: 'read_file',
    description: 'Read the current contents of one project file. Use it before editing a file you have only seen as an outline or a name.',
    input_schema: { type: 'object' as const, properties: { path: { type: 'string' as const, description: 'File path, e.g. src/components/Sidebar.tsx' } }, required: ['path'] },
  },
  {
    name: 'search_files',
    description: 'Find every line in the project that contains a piece of text (not case sensitive). Use it to find where something is defined or used.',
    input_schema: { type: 'object' as const, properties: { query: { type: 'string' as const, description: 'The exact text to look for.' } }, required: ['query'] },
  },
  {
    name: 'check_project',
    description: 'Check that the project still builds with your changes. Call it after your writes and edits; if it reports an error, fix it.',
    input_schema: { type: 'object' as const, properties: {}, required: [] as string[] },
  },
]

export const LOOK_TOOLS_RULE = '\n\n━━━ LOOKING AND CHECKING ━━━\nYou can also call read_file, search_files and check_project. Rules 4 and 6 allow this: read a file first whenever you have only its outline or name, then make your change in a later turn. After the last change, call check_project once; if it reports a build error, fix it and check again. Do not mention these calls in your reply.'

/** Lookups that reach outside the project (lib/builder-tools/outside). */
export interface Outside { readPage?: (url: string) => Promise<ToolOutcome>; appErrors?: () => Promise<string>; database?: () => Promise<ToolOutcome>; connected?: (input: Record<string, unknown>) => Promise<ToolOutcome>; otherProject?: (input: Record<string, unknown>) => Promise<ToolOutcome> }

export function createWorkspace(files: Record<string, unknown>, bundle: Bundler, outside: Outside = {}) {
  const map: Record<string, string> = {}
  for (const [path, v] of Object.entries(files)) {
    const content = typeof v === 'string' ? v : (v as { content?: unknown } | null)?.content
    if (typeof content === 'string') map[path] = content
  }

  return {
    content: (path: string) => map[path],
    write(path: string, content: string) { map[path] = content },

    /** False when the search text is not in the file, so the builder can be told at once instead of the change being dropped. */
    edit(path: string, search: string, replace: string): boolean {
      const result = applyEdits(map, [{ path, search, replace }])
      if (result.failedPaths.length) return false
      if (result.updated[path] !== undefined) map[path] = result.updated[path]
      return true
    },

    async run(name: string, input: Record<string, unknown>): Promise<ToolOutcome> {
      if (name === 'read_file') {
        const path = String(input.path ?? '')
        const text = Object.prototype.hasOwnProperty.call(map, path) ? map[path] : undefined
        if (text === undefined) return { content: `No file at ${path}. Files: ${Object.keys(map).join(', ')}`, isError: true }
        return { content: text.length > MAX_READ_CHARS ? `${text.slice(0, MAX_READ_CHARS)}\n… cut off: ${text.length - MAX_READ_CHARS} more characters. Use search_files to find the part you need.` : text }
      }
      if (name === 'search_files') {
        const q = String(input.query ?? '').toLowerCase()
        if (!q) return { content: 'Give the text to look for.', isError: true }
        const hits: string[] = []
        for (const [path, text] of Object.entries(map)) {
          const lines = text.split('\n')
          for (let i = 0; i < lines.length && hits.length <= MAX_MATCHES; i++) {
            if (lines[i].toLowerCase().includes(q)) hits.push(`${path}:${i + 1}: ${lines[i].trim().slice(0, 200)}`)
          }
        }
        if (!hits.length) return { content: 'No matches.' }
        return { content: hits.slice(0, MAX_MATCHES).join('\n') + (hits.length > MAX_MATCHES ? '\n… more matches not shown.' : '') }
      }
      if (name === 'check_project') {
        try {
          const { error } = await bundle(map)
          if (error) return { content: `The project does not build:\n${error.slice(0, 2000)}`, isError: true }
          const missing = missingComponents(map)
          if (missing.length) return { content: `The project builds, but would crash on opening. Used but never imported or written:\n${missing.slice(0, 10).map(m => `${m.path}: ${m.name}`).join('\n')}`, isError: true }
          // A check that cannot run here says nothing rather than failing the whole build check.
          const faults = await typeFaults(map).catch(() => [])
          if (faults.length) return { content: `The project builds, but these would fail on opening. Fix them:\n${faults.map(f => `${f.path}:${f.line}: ${f.message}`).join('\n')}`, isError: true }
          return { content: 'The project builds.' }
        } catch {
          return { content: 'The check could not run. Do not claim it passed.', isError: true }
        }
      }
      if (name === 'read_page' && outside.readPage) return outside.readPage(String(input.url ?? ''))
      if (name === 'read_app_errors' && outside.appErrors) {
        try { return { content: await outside.appErrors() } } catch { return { content: 'The error reports could not be loaded.', isError: true } }
      }
      if (name === 'read_database' && outside.database) return outside.database()
      if (name === 'use_connected_tool' && outside.connected) return outside.connected(input)
      if (name === 'read_other_project' && outside.otherProject) return outside.otherProject(input)
      return { content: 'Unknown tool.', isError: true }
    },
  }
}

export type Workspace = ReturnType<typeof createWorkspace>
