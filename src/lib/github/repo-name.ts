/** Names to try for a new repository, from the project's name: the next one is used only if the last is taken. */
export function repoNames(projectName: string | null | undefined): string[] {
  const base = String(projectName ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'my-app'
  return [base, `${base}-app`, `${base}-2`, `${base}-3`]
}
