import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getDesk, loadTeam } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import UploadClient from './UploadClient'
import NoAccess from '../NoAccess'

export const metadata: Metadata = { title: 'Upload leads — sales desk', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function DeskUploadPage() {
  const { user, admin } = await getDesk()
  if (!user) return <NoAccess />
  if (!seesAll(user)) redirect('/desk')
  let team: { email: string; name: string }[] = []
  let error: string | null = null
  try { team = await loadTeam(admin) } catch (e) { error = e instanceof Error ? e.message : 'unknown error' }
  return <UploadClient user={user} team={team} loadError={error} />
}
