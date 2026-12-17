// The address the mobile build service uses to fetch a project's files. It is signed for ONE project and expires, so a copy of it (in a server log or a
// build log) cannot be used to read any other project, or this one later. It replaces a single fixed password that opened every project.
import { internalSecret, signParams, verifyParams } from './internal-auth'

export const BUILD_LINK_MS = 2 * 60 * 60 * 1000

export function buildFilesUrl(appUrl: string, projectId: string, now = Date.now()): string {
  const exp = String(now + BUILD_LINK_MS)
  const q = new URLSearchParams({ projectId, exp, sig: signParams({ projectId, exp, use: 'build-files' }) })
  return `${appUrl.replace(/\/$/, '')}/api/appetize/files?${q.toString()}`
}

export function verifyBuildFilesLink(params: URLSearchParams, now = Date.now()): boolean {
  const projectId = params.get('projectId') ?? ''
  const exp = params.get('exp') ?? ''
  if (!internalSecret() || !projectId || !/^\d+$/.test(exp) || Number(exp) < now) return false
  return verifyParams({ projectId, exp, use: 'build-files' }, params.get('sig') ?? '')
}
