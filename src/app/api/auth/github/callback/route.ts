import { sealToken } from '@/lib/github/token'
import { createServiceClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code')
  const state = req.nextUrl.searchParams.get('state')

  if (!code) return NextResponse.redirect(new URL('/dashboard?error=github_denied', req.url))

  try {
    // Exchange code for token
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
      }),
    })
    const tokenData = await tokenRes.json()
    const accessToken = tokenData.access_token
    if (!accessToken) throw new Error('No access token')

    // Get GitHub user info
    const userRes = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/vnd.github.v3+json' },
    })
    const githubUser = await userRes.json()

    // Save to Supabase
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.redirect(new URL('/login', req.url))

    // Written by the server: the browser never needs to touch this table's token.
    const { error: saveError } = await createServiceClient().from('github_connections').upsert({
      user_id: user.id,
      github_user_id: githubUser.id,
      github_username: githubUser.login,
      github_avatar: githubUser.avatar_url,
      access_token: sealToken(accessToken),
      connected_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    if (saveError) throw new Error('could not save the GitHub connection: ' + saveError.message)

    // Parse state for project redirect
    let projectId = ''
    try { projectId = JSON.parse(Buffer.from(state || '', 'base64').toString()).projectId } catch {}

    const redirect = projectId ? `/project/${projectId}?github=connected` : '/dashboard?github=connected'
    return NextResponse.redirect(new URL(redirect, req.url))
  } catch (err) {
    console.error('GitHub OAuth error:', err)
    return NextResponse.redirect(new URL('/dashboard?error=github_failed', req.url))
  }
}
