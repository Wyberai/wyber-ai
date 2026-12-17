// Is the open project a phone app? The phone editor sets only the framework (not the type), and a phone project can still carry the web
// starter's src/App.tsx beside its real App.tsx. Found live on 7 Dec: two guesses missed, and the phone editor listed web designs.

type Project = { project_type?: string; framework?: string } | null | undefined
type Files = Record<string, { content?: string } | string | undefined>

export function isPhoneProject(project: Project, files: Files): boolean {
  if (project?.project_type === 'mobile' || project?.framework === 'react-native') return true
  const entry = files['App.tsx']
  return /from ['"]react-native['"]/.test(typeof entry === 'string' ? entry : entry?.content ?? '')
}
