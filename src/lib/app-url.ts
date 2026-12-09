/** The address of this site. A missing setting on the live site must never turn into a localhost link in someone's inbox. */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  const set = env.NEXT_PUBLIC_APP_URL?.trim()
  const fallback = env.NODE_ENV === 'production' || env.VERCEL_ENV ? 'https://wyberai.com' : 'http://localhost:3000'
  return (set || fallback).replace(/\/+$/, '')
}
