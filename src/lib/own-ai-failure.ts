// What to tell someone whose build stopped because their own AI account refused the request. Their provider's own words, cleaned
// of anything that looks like a key, plus where to fix it. Used only while a request runs on the person's own key.

/* eslint-disable @typescript-eslint/no-explicit-any */
export function ownAiFailureNote(err: unknown): string {
  const e = err as any
  const status: number | undefined = typeof e?.status === 'number' ? e.status : undefined
  let detail = String(e?.error?.error?.message ?? e?.error?.message ?? e?.message ?? '')
  detail = detail.replace(/^\d{3}\s*/, '').replace(/\{[\s\S]*"message"\s*:\s*"([^"]+)"[\s\S]*\}/, '$1')
  detail = detail.replace(/\b(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{10,}|gsk_[A-Za-z0-9]{8,}|xai-[A-Za-z0-9]{8,})\b/g, '[key]').trim().slice(0, 220)
  const hint =
    status === 401 || status === 403 ? 'Your AI provider did not accept the key.'
    : status === 404 ? 'Your AI provider could not find that model on your account.'
    : status === 429 ? 'Your AI provider is limiting requests or your balance there has run out.'
    : status && status >= 500 ? 'Your AI provider had a problem. Try again in a moment.'
    : 'Your AI provider stopped the build.'
  return `${hint}${detail ? ` It said: "${detail}".` : ''} Nothing was charged here. Check your key and model in Settings → API Keys, or switch to WyberAi credits with the key button next to your credits (or in Settings → API Keys). Your key stays saved.`
}
