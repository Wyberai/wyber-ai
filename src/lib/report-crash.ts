import * as Sentry from '@sentry/nextjs'

/** For the error screens, which tell the person "our team has been notified": this is the notifying. */
export function reportCrash(error: Error & { digest?: string }): void {
  Sentry.captureException(error)
  try {
    void fetch('/api/client-error', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: String(error?.message ?? error).slice(0, 500), path: window.location.pathname, digest: error?.digest }),
    }).catch(() => {})
  } catch { /* the page has already failed once; say nothing more */ }
}
