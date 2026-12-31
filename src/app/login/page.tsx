'use client'
import { SignalFrame } from '@/components/signal/SignalFrame'
import { AuthForm } from '@/components/signal/AuthForm'
import { CompanySignIn, TEAM_SSO_ON } from '@/components/signal/CompanySignIn'

export default function LoginPage() {
  return (
    <SignalFrame bare>
      <div className="sg-wrap"><AuthForm mode="login" />{TEAM_SSO_ON && <CompanySignIn />}</div>
    </SignalFrame>
  )
}
