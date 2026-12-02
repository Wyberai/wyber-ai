// The design options people can browse (/components). Each one is a page section from the Wyber Sections library
// (src/lib/wyber-sections.ts) with ready sample content, so the gallery can show the real thing running.
//
// Browsing is free. Applying one to a project is a normal small edit (the same price as any small edit, nothing on a person's own key),
// asked for in plain words that name the design, so no new billing is involved. The exact price is read from the credit tables, never typed here.

import { WYBER_SECTION_NAMES } from './wyber-sections'

export type GalleryCategory = 'Header' | 'Hero' | 'Features' | 'Steps' | 'About' | 'FAQ' | 'Call to action' | 'Contact' | 'Footer' | 'Extras'

export interface GalleryOption {
  /** The exported name in the sections library, for example HeroEditorial. */
  id: string
  label: string
  category: GalleryCategory
  /** One plain sentence on what makes it different from its neighbours. */
  blurb: string
  /** The JSX that renders it with sample content. */
  usage: string
}

const LINKS = `[{ label: 'Services', href: '#services' }, { label: 'About', href: '#about' }, { label: 'Contact', href: '#contact' }]`
const ITEMS = `[
  { title: 'Puncture and tyre care', text: 'Same-day fixes with the right tube for your ride.', meta: 'From 150' },
  { title: 'Full service', text: 'Brakes, gears, chain and a safety check, written down.', meta: 'From 600' },
  { title: 'Custom builds', text: 'Pick the parts and we put it together and tune it.', meta: 'Quote' },
  { title: 'Pickup and drop', text: 'We collect from your door and bring it back ready.', meta: 'Free nearby' },
]`
const FAQ = `[
  { question: 'How long does a service take?', answer: 'Most bicycles are ready the same evening.' },
  { question: 'Do you fix electric bicycles?', answer: 'Yes, everything except the battery pack itself.' },
  { question: 'Can I get a price first?', answer: 'Send a photo and we will give you a fixed price.' },
]`
const HERO_COMMON = `eyebrow="Pune, since 2012" headline="Bicycle repairs that last" accent="the whole season" sub="Honest work, fixed prices and a written note of what we changed." cta="Book a service" secondaryLabel="See prices" secondaryHref="#services"`
const FACTS = `[{ label: 'Address', value: 'Shop 4, Lane 2, Pune' }, { label: 'Hours', value: 'Mon to Sat, 9am to 7pm' }, { label: 'Phone', value: '+91 90000 00000' }]`
const MEDIA = `<div className="h-full min-h-[240px] w-full bg-muted" />`

type Raw = Omit<GalleryOption, 'usage'> & { usage: string }

const RAW: Raw[] = [
  { id: 'HeaderBar', label: 'Header: bar', category: 'Header', blurb: 'Brand on the left, links in the middle, one button on the right.', usage: `<HeaderBar brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} />` },
  { id: 'HeaderCentered', label: 'Header: centred', category: 'Header', blurb: 'The brand sits in the middle with links on both sides.', usage: `<HeaderCentered brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} />` },
  { id: 'HeaderIndex', label: 'Header: index', category: 'Header', blurb: 'Numbered links like the contents of a book.', usage: `<HeaderIndex brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} />` },

  { id: 'HeroSplitPhoto', label: 'Hero: split with photo', category: 'Hero', blurb: 'Big headline on one side and a photo on the other.', usage: `<HeroSplitPhoto ${HERO_COMMON} media={${MEDIA}} />` },
  { id: 'HeroEditorial', label: 'Hero: editorial', category: 'Hero', blurb: 'Oversized type with thin rules, like a magazine opening.', usage: `<HeroEditorial ${HERO_COMMON} />` },
  { id: 'HeroCentered', label: 'Hero: centred', category: 'Hero', blurb: 'Everything centred and calm, one clear action.', usage: `<HeroCentered ${HERO_COMMON} />` },
  { id: 'HeroFullBleed', label: 'Hero: full photo', category: 'Hero', blurb: 'The photo fills the first screen with the headline over it.', usage: `<HeroFullBleed ${HERO_COMMON} media={${MEDIA}} />` },
  { id: 'HeroMinimal', label: 'Hero: minimal', category: 'Hero', blurb: 'Only words and space. For people who need no decoration.', usage: `<HeroMinimal ${HERO_COMMON} />` },

  { id: 'FeaturesIndex', label: 'Features: index list', category: 'Features', blurb: 'A numbered list with hairline rules.', usage: `<FeaturesIndex eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesCards', label: 'Features: cards', category: 'Features', blurb: 'Even cards in a grid, easy to scan.', usage: `<FeaturesCards eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesBento', label: 'Features: bento', category: 'Features', blurb: 'Tiles of different sizes so one idea leads.', usage: `<FeaturesBento eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesGrid', label: 'Features: plain grid', category: 'Features', blurb: 'Quiet columns with no boxes.', usage: `<FeaturesGrid eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },

  { id: 'StepsColumns', label: 'Steps: columns', category: 'Steps', blurb: 'Three or four steps side by side.', usage: `<StepsColumns eyebrow="How it works" title="Three simple steps" items={${ITEMS}.slice(0, 3)} />` },
  { id: 'StepsTimeline', label: 'Steps: timeline', category: 'Steps', blurb: 'Steps down a line, good for longer processes.', usage: `<StepsTimeline eyebrow="How it works" title="Three simple steps" items={${ITEMS}.slice(0, 3)} />` },

  { id: 'AboutSplit', label: 'About: split', category: 'About', blurb: 'Words on one side, a picture on the other.', usage: `<AboutSplit eyebrow="About" title="A small shop that cares" paragraphs={['We started with one stand and a toolbox.', 'Today we look after bicycles from all over the city.']} media={${MEDIA}} />` },
  { id: 'AboutBand', label: 'About: band', category: 'About', blurb: 'A wide band with a short story and a strip of facts.', usage: `<AboutBand eyebrow="About" title="A small shop that cares" paragraphs={['We started with one stand and a toolbox.', 'Today we look after bicycles from all over the city.']} media={${MEDIA}} />` },

  { id: 'FaqSplit', label: 'FAQ: split', category: 'FAQ', blurb: 'Heading on the left, questions on the right.', usage: `<FaqSplit eyebrow="Questions" title="Before you visit" faq={${FAQ}} />` },
  { id: 'FaqBoxed', label: 'FAQ: boxed', category: 'FAQ', blurb: 'Each question in its own box.', usage: `<FaqBoxed eyebrow="Questions" title="Before you visit" faq={${FAQ}} />` },

  { id: 'CtaBand', label: 'Call to action: band', category: 'Call to action', blurb: 'One strong line and one button across the page.', usage: `<CtaBand title="Ready for a smoother ride?" description="Bring it in or book a pickup." cta="Book a service" secondaryLabel="Call us" secondaryHref="#contact" />` },
  { id: 'CtaSplit', label: 'Call to action: split', category: 'Call to action', blurb: 'The line on the left, the buttons on the right.', usage: `<CtaSplit title="Ready for a smoother ride?" description="Bring it in or book a pickup." cta="Book a service" secondaryLabel="Call us" secondaryHref="#contact" />` },
  { id: 'CtaPhoto', label: 'Call to action: photo', category: 'Call to action', blurb: 'The ask sits over a full photo.', usage: `<CtaPhoto title="Ready for a smoother ride?" description="Bring it in or book a pickup." cta="Book a service" media={${MEDIA}} />` },

  { id: 'ContactSplit', label: 'Contact: split', category: 'Contact', blurb: 'Details on one side, the form on the other.', usage: `<ContactSplit eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}}><div className="rounded-md border border-border p-6 text-sm text-muted-foreground">Your enquiry form goes here.</div></ContactSplit>` },
  { id: 'ContactCentered', label: 'Contact: centred', category: 'Contact', blurb: 'Everything centred under one heading.', usage: `<ContactCentered eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}}><div className="rounded-md border border-border p-6 text-sm text-muted-foreground">Your enquiry form goes here.</div></ContactCentered>` },
  { id: 'VisitList', label: 'Contact: visit list', category: 'Contact', blurb: 'Address, hours and phone as a clean list.', usage: `<VisitList eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}} />` },

  { id: 'FooterGiant', label: 'Footer: giant name', category: 'Footer', blurb: 'The brand name set huge across the bottom.', usage: `<FooterGiant brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: ${LINKS} }]} note="Made with care in Pune" />` },
  { id: 'FooterSlim', label: 'Footer: slim', category: 'Footer', blurb: 'One quiet line of links and a note.', usage: `<FooterSlim brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: ${LINKS} }]} note="Made with care in Pune" />` },

  { id: 'PhotoBand', label: 'Photo band', category: 'Extras', blurb: 'A wide picture strip to break up the page.', usage: `<PhotoBand media={${MEDIA}} caption="Our workshop on a busy morning" />` },
  { id: 'FactTicker', label: 'Fact ticker', category: 'Extras', blurb: 'A moving line of short facts, like opening hours and ratings.', usage: `<FactTicker label="Today" items={['Open until 7pm', 'Same-day repairs', 'Free pickup nearby', 'Fixed prices']} />` },
]

export const GALLERY: GalleryOption[] = RAW

export const GALLERY_CATEGORIES: GalleryCategory[] = ['Header', 'Hero', 'Features', 'Steps', 'About', 'FAQ', 'Call to action', 'Contact', 'Footer', 'Extras']

/** The files the preview needs to show one option: a tiny page that renders it on the site's semantic colours. */
export function previewFilesFor(option: GalleryOption): Record<string, { content: string; path: string }> {
  const app = `import React from 'react'
import { ${option.id} } from './wyber-sections'

export default function App() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      ${option.usage}
    </main>
  )
}
`
  return { 'src/App.tsx': { path: 'src/App.tsx', content: app } }
}

/** What to say to the editor's chat to switch a page section to this design. Plain words that name the design. */
export function requestFor(option: GalleryOption): string {
  return `Change the ${option.category.toLowerCase()} section to the "${option.label}" design (${option.id} from the Wyber sections). Keep all my text, pictures and details exactly as they are.`
}

export const BROWSE_NOTE = 'Browsing is free. Switching a section on your own page is one small edit, the same price as any small edit, and nothing when you build on your own key.'

/** Every option must be a name the sections library really exports. */
export const GALLERY_NAMES_KNOWN = GALLERY.every(o => (WYBER_SECTION_NAMES as readonly string[]).includes(o.id))
