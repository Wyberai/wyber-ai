import { WyberLogo } from '@/components/shared/WyberLogo'
import GoogleButton from './GoogleButton'
import '../desk.css'

const PROBLEMS: Record<string, string> = {
  not_invited: 'That Google account has not been added to the sales desk. Ask your team lead, or choose your work account.',
  failed: 'Google sign-in did not finish. Please try again.',
}

/** Staff sign-in with Google. Access comes from the team list, checked in /auth/callback and on every desk page. */
export default async function DeskLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const problem = PROBLEMS[(await searchParams).error ?? '']
  return (
    <div className="desk">
      <main className="desk-signin">
        <div className="desk-card">
          <WyberLogo theme="auto" markSize={30} />
          <h1>Sales desk</h1>
          <p>Sign in with your work Google account. Only invited staff can get in.</p>
          {problem && <div className="desk-error" role="alert" style={{ marginTop: 14 }}>{problem}</div>}
          <GoogleButton />
        </div>
      </main>
    </div>
  )
}
