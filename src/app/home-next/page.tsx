import type { Metadata } from 'next'
import '@/styles/home-next.css'
import { resolveRegion } from '@/lib/region'
import { HomeNext } from '@/components/signal/HomeNext'

// Prototype of a redesigned homepage. Not linked from anywhere and kept out of search while it is being judged.
export const metadata: Metadata = {
  title: 'WyberAi (homepage prototype)',
  robots: { index: false, follow: false },
}

export default async function HomeNextPage() {
  const usd = (await resolveRegion()) !== 'INR'
  return <HomeNext usd={usd} />
}
