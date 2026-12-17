// "Deploy to Vercel" for a person's own GitHub repository. This is only a link to Vercel's own import page with the repository
// already chosen; they sign in to their own Vercel account there. Nothing of theirs is sent from here and we hold no token.

const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/

/** The import link for "owner/name", or null when the text is not a GitHub repository name. */
export function vercelImportUrl(fullName: string): string {
  if (!REPO.test(fullName)) return 'https://vercel.com/new'
  return `https://vercel.com/new/import?s=${encodeURIComponent(`https://github.com/${fullName}`)}`
}
