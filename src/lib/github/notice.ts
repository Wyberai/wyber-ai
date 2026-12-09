// What to tell the person when GitHub did not do what we asked. Kept apart from the GitHub client so it can be used (and tests can mock the client) on its own.

/** A sentence we wrote for the person. It is shown as it is. */
export class GitHubNotice extends Error {}

/** What to tell the person when GitHub did not do what we asked: plain words, nothing from GitHub's own text, never the token. */
export function githubMessage(e: unknown): string {
  // A message written by us for the person (for example "too many files to bring in here") is kept as written.
  if (e instanceof GitHubNotice) return e.message;
  const status = (e as { status?: number })?.status;
  const headers = ((e as { response?: { headers?: Record<string, string> } })?.response?.headers ?? {}) as Record<string, string>;
  const text = String((e as { message?: string })?.message ?? '');
  if (status === 401) return 'GitHub did not accept the connection. It may have expired: reconnect GitHub and try again.';
  if (status === 403 || status === 429) {
    if (headers['x-ratelimit-remaining'] === '0' || headers['retry-after'] || /rate limit|abuse/i.test(text)) return 'GitHub is limiting how fast we can send. Wait a few minutes and try again.';
    if (/saml|single sign-on|sso/i.test(text)) return 'This GitHub organisation needs you to authorise the connection for it (single sign-on). Do that in GitHub, then try again.';
    return 'GitHub did not allow this. The connection may not have permission to write to that repository.';
  }
  if (status === 404) return 'GitHub could not find that repository, or the connection cannot see it.';
  if (status === 422 || status === 409) return 'GitHub did not accept that change. The repository may have changed since you last looked: pull its changes, then try again.';
  if (status !== undefined && status >= 500) return 'GitHub is not answering right now. Nothing was changed. Try again in a few minutes.';
  if (status === undefined) return 'GitHub could not be reached. Nothing was changed. Try again in a few minutes.';
  return 'GitHub did not accept that request. Nothing was changed.';
}
