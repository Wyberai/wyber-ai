import type { Metadata } from 'next'
import { resolveRegion } from '@/lib/region'
import { DEFAULT_OG_IMAGES } from '@/lib/og-default'
import { ConsultView } from './ConsultView'

export const metadata: Metadata = {
  title: 'Free app idea call: leave with a plan to build it',
  description: 'Book a free 30-minute call with the founder of WyberAi. Describe your app idea in plain English and get a written breakdown within 24 hours: what to build first, the tools it needs, and what it takes to build.',
  openGraph: {
    images: DEFAULT_OG_IMAGES,
    title: 'Free app idea call: leave with a plan to build it',
    description: '30 minutes with the founder. A written MVP plan within 24 hours. Free, no card, no obligation.',
  },
}

export default async function ConsultPage() {
  const usd = (await resolveRegion()) !== 'INR'
  return <ConsultView usd={usd} />
}
