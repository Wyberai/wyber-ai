// Has this session passed the second step? A password alone gives aal1. Settings that weaken two-factor (clearing it, handing out new
// recovery codes) are for a session that has passed it. Someone with no authenticator at all (nextLevel is aal1) is not asked.
// If the answer cannot be read, the answer is no: these are rare actions, and a wrong yes would be a way round the second step.
type Client = { auth: { mfa: { getAuthenticatorAssuranceLevel: () => PromiseLike<{ data: { currentLevel: string | null; nextLevel: string | null } | null }> } } }

export async function needsSecondStep(supabase: Client): Promise<boolean> {
  try {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    return !data || (data.nextLevel === 'aal2' && data.currentLevel !== 'aal2')
  } catch { return true }
}
