// What a service's refusal of our "is this key real" read means. A wrong key and a real key that is not allowed to make that one read look alike
// (both get a 4xx), but they are opposite news for the person: the first must be fixed, the second is a safe, narrower key (a send-only email key,
// a restricted payments key) that works for what the app needs. Refusing the second would keep the careful customers out.
//
//   no       the service does not know this key: it is wrong, expired or revoked
//   limited  the service knows this key but it may not make the check read: save it, and say it could not be fully checked
//   unknown  the service did not give an answer about the key (down, busy, odd reply): try again

export type Refusal = 'no' | 'limited' | 'unknown'

const BAD_KEY = /invalid.{0,3}token|invalid.{0,3}(api.{0,3})?key|bad credentials|expired|revoked|not active|unauthori[sz]ed|authentication|api key (is )?not valid|api_key_invalid/i
const NARROW_KEY = /restricted_api_key|restricted to only send/i

/** For a response that was not a success. */
export function judgeRefusal(status: number, body: string): Refusal {
  const text = String(body ?? '').slice(0, 2000)
  if (status === 401) return NARROW_KEY.test(text) ? 'limited' : 'no'
  if (status === 403) return BAD_KEY.test(text) ? 'no' : 'limited'
  // Resend and Google answer a wrong key with a 400 that says so.
  if (status === 400 && /api key (is )?(not valid|invalid)|invalid api key|api_key_invalid/i.test(text)) return 'no'
  return 'unknown'
}
