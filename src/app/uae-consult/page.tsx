import type { Metadata } from 'next'
import { DEFAULT_OG_IMAGES } from '@/lib/og-default'
import { UAE_DESCRIPTION, UAE_TITLE, uaeHoursLive } from '@/lib/uae-consult'
import { UaeView } from '@/components/consult/UaeView'

// /uae-consult is the UAE campaign's own page: in the homepage design, with the shared consultation page's promises for the UAE market (English only, prices in US dollars,
// opening hours, the questions a UAE visitor asks). It has its own address so the campaign has its own tracking path, and it shows the
// same page to everyone, wherever a reviewer or visitor loads it from. Kept out of search results: it is an ad landing page.
export const metadata: Metadata = {
  title: UAE_TITLE,
  description: UAE_DESCRIPTION,
  robots: { index: false, follow: true },
  openGraph: { images: DEFAULT_OG_IMAGES, title: UAE_TITLE, description: UAE_DESCRIPTION },
}

// Read on each request, so linking the UAE calendar (CAL_UAE_LINK in Vercel) needs no code change.
export const dynamic = 'force-dynamic'

export default function UaeConsultPage() {
  const calLink = process.env.CAL_UAE_LINK?.trim() || undefined
  return <UaeView calLink={calLink} hoursLive={uaeHoursLive()} />
}
