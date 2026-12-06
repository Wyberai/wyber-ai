import type { Metadata } from 'next'
import { DEFAULT_OG_IMAGES } from '@/lib/og-default'
import { UAE_BUILD_DESCRIPTION, UAE_BUILD_EYEBROW, UAE_BUILD_LEDE, UAE_BUILD_PLACEHOLDER, UAE_BUILD_TITLE } from '@/lib/uae-build'
import { DoorView } from '@/components/signal/DoorView'
import { SignalFrame } from '@/components/signal/SignalFrame'
import { AnswerHero } from '@/components/signal/AnswerHero'
import { Theatre } from '@/components/signal/Theatre'
import { Tour } from '@/components/signal/Tour'
import { Faq, FinalCta, PricingBand, Section, TypeCards } from '@/components/signal/sections'

// /uae-build is where the UAE product ads land: the /create page (same prompt box, same hand-off to the first build) with a UAE
// opening. US dollars, English only, shown the same to everyone. Kept out of search results: it is an ad landing page.
export const metadata: Metadata = {
  title: UAE_BUILD_TITLE,
  description: UAE_BUILD_DESCRIPTION,
  robots: { index: false, follow: true },
  openGraph: { images: DEFAULT_OG_IMAGES, title: UAE_BUILD_TITLE, description: UAE_BUILD_DESCRIPTION },
}

export default function UaeBuildPage() {
  return (
    <SignalFrame>
      <DoorView door="create" />
      <div className="sg-wrap">
        <AnswerHero door="idea" eyebrow={UAE_BUILD_EYEBROW} title={<>Describe your app. See the price <span className="sg-em">before it builds.</span></>} lede={UAE_BUILD_LEDE} placeholder={UAE_BUILD_PLACEHOLDER} video="/signal/build.mp4" poster="/signal/build.jpg" alt="An app taking shape from nothing" />
      </div>
      <Section label="What you can build" title="Four kinds of project, one place"><TypeCards /></Section>
      <Section id="watch" label="Watch it work" title="A build, start to finish"><Theatre usd /></Section>
      <Section label="Inside the editor" title="Keeps going after the first build"><Tour usd /></Section>
      <PricingBand />
      <Faq />
      <FinalCta />
    </SignalFrame>
  )
}
