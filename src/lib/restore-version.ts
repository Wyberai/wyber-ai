// Going back to a saved version. Every restore button uses this, because one of them only changed the screen:
// the person saw the old version, then lost it at the next reload or publish.
import { useEditorStore } from '@/store/editor'
import { persistProjectFiles } from '@/lib/persist-project'

const languageOf = (path: string) =>
  /\.tsx?$/.test(path) ? 'typescript' : /\.jsx?$/.test(path) ? 'javascript' : /\.css$/.test(path) ? 'css' : /\.json$/.test(path) ? 'json' : /\.html$/.test(path) ? 'html' : /\.md$/.test(path) ? 'markdown' : 'plaintext'

/** Shows the saved files and saves them to the project. False when the save did not reach the server. */
export async function restoreVersion(projectId: string, saved: Record<string, string | { content?: string }>): Promise<boolean> {
  const files = Object.fromEntries(Object.entries(saved).map(([path, v]) => [path, { path, content: typeof v === 'string' ? v : v?.content ?? '', language: languageOf(path) }]))
  const { setFiles, setHasGeneratedFiles, project } = useEditorStore.getState()
  setFiles(files as Parameters<typeof setFiles>[0])
  setHasGeneratedFiles(true)
  return persistProjectFiles(projectId, files as Parameters<typeof persistProjectFiles>[1], project?.userId)
}
