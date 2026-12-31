import type { Metadata } from 'next'
import { getDesk } from '@/lib/desk/server'
import { callingReady } from '@/lib/desk/twilio'
import { plivoReady } from '@/lib/desk/plivo'
import PowerClient from './PowerClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Power dialer — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskPowerPage() {
  const { user } = await getDesk()
  if (!user) return <NoAccess />
  return <PowerClient user={user} us={callingReady()} india={plivoReady()} />
}
