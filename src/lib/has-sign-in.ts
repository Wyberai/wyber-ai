// Does this app already ask people to sign in: either the added login, or the app's own code calling real sign-in.
import { codeText, REAL_AUTH } from './data-mode'
import { hasLogin } from './login-kit/install'

export function hasSignIn(files: Record<string, { content?: string } | string | undefined> | null | undefined): boolean {
  const all = files ?? {}
  return hasLogin(all as Parameters<typeof hasLogin>[0]) || REAL_AUTH.test(codeText(all))
}
