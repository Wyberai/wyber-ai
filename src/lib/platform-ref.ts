// Which Supabase project is WyberAi's OWN database. Several routes refuse to run customer SQL, scans or setup against it. They used to find it by
// matching "<ref>.supabase.co" in NEXT_PUBLIC_SUPABASE_URL, which sees nothing when the platform is served from its own domain (api.wyberai.com).
// A Supabase key is a signed token that carries the project's ref, so the ref is also read from the public key, which every deployment has.

const REF = /^[a-z0-9]{15,30}$/

function refFromJwt(token: string | undefined): string {
  try {
    const part = (token ?? '').split('.')[1]
    if (!part) return ''
    const claims = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as { ref?: unknown }
    return typeof claims.ref === 'string' && REF.test(claims.ref) ? claims.ref : ''
  } catch { return '' }
}

/** The platform's project ref, or an empty string when it cannot be told. Reads the environment each time, so tests can change it. */
export function platformRef(env: Record<string, string | undefined> = process.env): string {
  const fromUrl = /https:\/\/([a-z0-9]+)\.supabase/i.exec(env.NEXT_PUBLIC_SUPABASE_URL ?? '')?.[1]
  return fromUrl ?? refFromJwt(env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ?? ''
}

/** True when a connected project is the platform's own. An unknown platform ref never matches anything. */
export const isPlatformRef = (ref: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean => {
  const mine = platformRef(env)
  return Boolean(mine && ref && ref === mine)
}
