// The design options people can browse (/components). Each one is a page section from the Wyber Sections library
// (src/lib/wyber-sections.ts) with ready sample content, so the gallery can show the real thing running.
//
// Browsing is free. Applying one to a project is a normal small edit (the same price as any small edit, nothing on a person's own key),
// asked for in plain words that name the design, so no new billing is involved. The exact price is read from the credit tables, never typed here.

import { WYBER_SECTION_NAMES } from './wyber-sections'
import { WYBER_UI_KIT_SOURCE } from './wyber-ui-kit'
import { WYBER_IMMERSIVE_SOURCE } from './wyber-immersive'
import { CATALOG } from './component-catalog'
import { MORE_META, WEB_CATEGORIES, type PieceCategory, type WebKind } from './ui-more'

export type GalleryCategory = 'Header' | 'Hero' | 'Features' | 'Steps' | 'About' | 'FAQ' | 'Call to action' | 'Contact' | 'Footer' | 'Extras' | 'Building blocks' | 'Clinic and booking' | 'Video and motion heroes' | 'Scroll stories' | 'Media' | 'Selling and proof' | 'Text effects' | 'Cards' | 'Product showcase' | 'App and data' | 'Forms' | 'AI features' | PieceCategory

export interface GalleryOption {
  /** The exported name in the sections library, for example HeroEditorial. */
  id: string
  label: string
  category: GalleryCategory
  /** One plain sentence on what makes it different from its neighbours. */
  blurb: string
  /** The JSX that renders it with sample content. */
  usage: string
  /** Where it is imported from in the preview page. Page sections by default; small pieces come from the UI kit. */
  from?: LibraryName
  /** Which kinds of web project it suits. Absent means every kind (see kindsOf). */
  kinds?: WebKind[]
  /** What applying it costs, 2 to 10. Absent means the price of its category (lib/block-price). */
  credits?: number
}

/** Made for selling or running software: out of place on a shop's or a clinic's page. */
export const SOFTWARE_ONLY = new Set(['PricingSwitch', 'PlanComparisonMatrix', 'ComparisonTable', 'ChangelogTimeline', 'TerminalFrame', 'CodeBlock', 'ProductStageHero', 'ThinkingOrbs', 'AIPlanCard', 'AIAssistantPanel', 'ReasoningTrace', 'AppStoreBadgeRow', 'BrowserFrame'])

/** The kinds of web project an option suits: what it says, else every kind, else only software for the software-only ones. */
export const kindsOf = (o: GalleryOption): WebKind[] => o.kinds ?? (SOFTWARE_ONLY.has(o.id) ? ['saas'] : ['website', 'app', 'saas'])

export type LibraryName = 'wyber-sections' | 'wyber-ui' | 'wyber-immersive'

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
// A stand-in for a photo: soft light in the site's own colours, so a design that wants a picture is shown full instead of with an empty grey box.
const MEDIA = `<div className="relative h-full min-h-[240px] w-full overflow-hidden bg-gradient-to-br from-primary/25 via-muted to-accent/25"><div className="absolute -right-10 -top-12 h-64 w-64 rounded-full bg-primary/30 blur-3xl" /><div className="absolute -bottom-20 left-1/4 h-72 w-72 rounded-full bg-accent/25 blur-3xl" /><div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-foreground/10 to-transparent" /></div>`

type Raw = Omit<GalleryOption, 'usage'> & { usage: string }

const RAW: Raw[] = [
  { id: 'HeaderBar', label: 'Header: bar', category: 'Header', blurb: 'Brand on the left, links in the middle, one button on the right.', usage: `<HeaderBar brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} />` },
  { id: 'HeaderCentered', label: 'Header: centred', category: 'Header', blurb: 'The brand sits in the middle with links on both sides.', usage: `<HeaderCentered brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} />` },
  { id: 'HeaderIndex', label: 'Header: index', category: 'Header', blurb: 'Numbered links like the contents of a book.', usage: `<HeaderIndex brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} />` },
  { id: 'HeaderTwoTier', label: 'Header: two tier', category: 'Header', blurb: 'A thin strip for hours and phone above the main bar.', usage: `<HeaderTwoTier brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} notes={['Mon to Sat, 9am to 7pm', '+91 90000 00000']} />` },
  { id: 'HeaderMenuOnly', label: 'Header: menu only', category: 'Header', blurb: 'Just the name and a Menu button that opens large links.', usage: `<HeaderMenuOnly brand="Spoke and Chain" links={${LINKS}} cta={<span>Book now</span>} />` },

  { id: 'HeroSplitPhoto', label: 'Hero: split with photo', category: 'Hero', blurb: 'Big headline on one side and a photo on the other.', usage: `<HeroSplitPhoto ${HERO_COMMON} media={${MEDIA}} />` },
  { id: 'HeroEditorial', label: 'Hero: editorial', category: 'Hero', blurb: 'Oversized type with thin rules, like a magazine opening.', usage: `<HeroEditorial ${HERO_COMMON} />` },
  { id: 'HeroCentered', label: 'Hero: centred', category: 'Hero', blurb: 'Everything centred and calm, one clear action.', usage: `<HeroCentered ${HERO_COMMON} />` },
  { id: 'HeroFullBleed', label: 'Hero: full photo', category: 'Hero', blurb: 'The photo fills the first screen with the headline over it.', usage: `<HeroFullBleed ${HERO_COMMON} media={${MEDIA}} />` },
  { id: 'HeroMinimal', label: 'Hero: minimal', category: 'Hero', blurb: 'Only words and space. For people who need no decoration.', usage: `<HeroMinimal ${HERO_COMMON} />` },
  { id: 'HeroStats', label: 'Hero: with figures', category: 'Hero', blurb: 'Headline on one side and three big figures on the other, no photo needed.', usage: `<HeroStats ${HERO_COMMON} facts={[{ label: 'Years open', value: '12' }, { label: 'Bicycles fixed', value: '9,000+' }, { label: 'Ready in', value: 'Same day' }]} />` },
  { id: 'HeroLead', label: 'Hero: with enquiry form', category: 'Hero', blurb: 'The headline beside a short form, so the first screen already asks.', usage: `<HeroLead ${HERO_COMMON} formTitle="Get a price"><form className="grid gap-3"><input aria-label="Your name" placeholder="Your name" className="h-12 rounded-lg border border-border bg-background px-4 text-foreground" /><input aria-label="Phone" placeholder="Phone" className="h-12 rounded-lg border border-border bg-background px-4 text-foreground" /><button type="button" className="h-12 rounded-lg bg-primary px-4 font-medium text-primary-foreground">Call me back</button></form></HeroLead>` },
  { id: 'HeroMosaic', label: 'Hero: photo mosaic', category: 'Hero', blurb: 'Words on top and three pictures of different sizes below.', usage: `<HeroMosaic ${HERO_COMMON} media={${MEDIA}} gallery={[${MEDIA}, ${MEDIA}]} />` },

  { id: 'FeaturesIndex', label: 'Features: index list', category: 'Features', blurb: 'A numbered list with hairline rules.', usage: `<FeaturesIndex eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesCards', label: 'Features: cards', category: 'Features', blurb: 'Even cards in a grid, easy to scan.', usage: `<FeaturesCards eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesBento', label: 'Features: bento', category: 'Features', blurb: 'Tiles of different sizes so one idea leads.', usage: `<FeaturesBento eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesGrid', label: 'Features: plain grid', category: 'Features', blurb: 'Quiet columns with no boxes.', usage: `<FeaturesGrid eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesZigzag', label: 'Features: zigzag', category: 'Features', blurb: 'One row each, a picture and words, switching sides down the page.', usage: `<FeaturesZigzag eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}.slice(0, 3)} />` },
  { id: 'FeaturesTabs', label: 'Features: tabs', category: 'Features', blurb: 'A list on the left; pick one and its details open on the right.', usage: `<FeaturesTabs eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={${ITEMS}} />` },
  { id: 'FeaturesChecklist', label: 'Features: checklist', category: 'Features', blurb: 'Short ticked points in two columns, for many small promises.', usage: `<FeaturesChecklist eyebrow="Services" title="What you get" description="Everything a bicycle needs." items={${ITEMS}} />` },

  { id: 'StepsColumns', label: 'Steps: columns', category: 'Steps', blurb: 'Three or four steps side by side.', usage: `<StepsColumns eyebrow="How it works" title="Three simple steps" items={${ITEMS}.slice(0, 3)} />` },
  { id: 'StepsTimeline', label: 'Steps: timeline', category: 'Steps', blurb: 'Steps down a line, good for longer processes.', usage: `<StepsTimeline eyebrow="How it works" title="Three simple steps" items={${ITEMS}.slice(0, 3)} />` },
  { id: 'StepsRail', label: 'Steps: rail', category: 'Steps', blurb: 'Numbered stops along one line, left to right.', usage: `<StepsRail eyebrow="How it works" title="Three simple steps" items={${ITEMS}.slice(0, 3)} />` },
  { id: 'StepsRows', label: 'Steps: big rows', category: 'Steps', blurb: 'A huge number, a title and a sentence on each ruled row.', usage: `<StepsRows eyebrow="How it works" title="Three simple steps" items={${ITEMS}.slice(0, 3)} />` },

  { id: 'AboutSplit', label: 'About: split', category: 'About', blurb: 'Words on one side, a picture on the other.', usage: `<AboutSplit eyebrow="About" title="A small shop that cares" paragraphs={['We started with one stand and a toolbox.', 'Today we look after bicycles from all over the city.']} media={${MEDIA}} />` },
  { id: 'AboutBand', label: 'About: band', category: 'About', blurb: 'A wide band with a short story and a strip of facts.', usage: `<AboutBand eyebrow="About" title="A small shop that cares" paragraphs={['We started with one stand and a toolbox.', 'Today we look after bicycles from all over the city.']} media={${MEDIA}} />` },
  { id: 'AboutFacts', label: 'About: with facts', category: 'About', blurb: 'The story on one side and a panel of key figures on the other.', usage: `<AboutFacts eyebrow="About" title="A small shop that cares" paragraphs={['We started with one stand and a toolbox.', 'Today we look after bicycles from all over the city.']} facts={[{ label: 'Open since', value: '2012' }, { label: 'Bicycles fixed', value: '9,000+' }, { label: 'Mechanics', value: '4' }]} />` },
  { id: 'AboutValues', label: 'About: values', category: 'About', blurb: 'A short story, then three things you stand for.', usage: `<AboutValues eyebrow="About" title="A small shop that cares" paragraphs={['We started with one stand and a toolbox, and we still fix every bicycle the way we would want ours fixed.']} values={[{ title: 'Fixed prices', text: 'You hear the price before we start.' }, { title: 'Written notes', text: 'Every job comes back with what we changed.' }, { title: 'Honest advice', text: 'If it is not worth fixing, we say so.' }]} />` },
  { id: 'AboutQuote', label: 'About: quote', category: 'About', blurb: 'One line from the founder set very large, then the story.', usage: `<AboutQuote eyebrow="About" title="Why we started" quote="A bicycle should be fixed once and fixed well." author="Rahul, founder" paragraphs={['We started with one stand and a toolbox.', 'Today we look after bicycles from all over the city.']} />` },

  { id: 'FaqSplit', label: 'FAQ: split', category: 'FAQ', blurb: 'Heading on the left, questions on the right.', usage: `<FaqSplit eyebrow="Questions" title="Before you visit" faq={${FAQ}} />` },
  { id: 'FaqBoxed', label: 'FAQ: boxed', category: 'FAQ', blurb: 'Each question in its own box.', usage: `<FaqBoxed eyebrow="Questions" title="Before you visit" faq={${FAQ}} />` },
  { id: 'FaqColumns', label: 'FAQ: two columns', category: 'FAQ', blurb: 'Every answer visible at once, in two columns.', usage: `<FaqColumns eyebrow="Questions" title="Before you visit" faq={${FAQ}} />` },
  { id: 'FaqSearch', label: 'FAQ: with search', category: 'FAQ', blurb: 'A search box above the questions, for a long list.', usage: `<FaqSearch eyebrow="Questions" title="Before you visit" faq={${FAQ}} />` },

  { id: 'CtaBand', label: 'Call to action: band', category: 'Call to action', blurb: 'One strong line and one button across the page.', usage: `<CtaBand title="Ready for a smoother ride?" description="Bring it in or book a pickup." cta="Book a service" secondaryLabel="Call us" secondaryHref="#contact" />` },
  { id: 'CtaSplit', label: 'Call to action: split', category: 'Call to action', blurb: 'The line on the left, the buttons on the right.', usage: `<CtaSplit title="Ready for a smoother ride?" description="Bring it in or book a pickup." cta="Book a service" secondaryLabel="Call us" secondaryHref="#contact" />` },
  { id: 'CtaPhoto', label: 'Call to action: photo', category: 'Call to action', blurb: 'The ask sits over a full photo.', usage: `<CtaPhoto title="Ready for a smoother ride?" description="Bring it in or book a pickup." cta="Book a service" media={${MEDIA}} />` },
  { id: 'CtaStrip', label: 'Call to action: slim strip', category: 'Call to action', blurb: 'A thin ruled strip with one line and one button.', usage: `<CtaStrip title="Ready for a smoother ride?" description="Bring it in or book a pickup." cta="Book a service" secondaryLabel="Call us" secondaryHref="#contact" />` },
  { id: 'CtaChecklist', label: 'Call to action: with checklist', category: 'Call to action', blurb: 'A card with the ask on one side and what they get on the other.', usage: `<CtaChecklist title="Book your service" description="Pick a day and we will confirm it." cta="Book a service" items={['Fixed price before we start', 'A written note of the work', 'Free pickup nearby']} />` },

  { id: 'ContactSplit', label: 'Contact: split', category: 'Contact', blurb: 'Details on one side, the form on the other.', usage: `<ContactSplit eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}}><div className="rounded-md border border-border p-6 text-sm text-muted-foreground">Your enquiry form goes here.</div></ContactSplit>` },
  { id: 'ContactCentered', label: 'Contact: centred', category: 'Contact', blurb: 'Everything centred under one heading.', usage: `<ContactCentered eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}}><div className="rounded-md border border-border p-6 text-sm text-muted-foreground">Your enquiry form goes here.</div></ContactCentered>` },
  { id: 'VisitList', label: 'Contact: visit list', category: 'Contact', blurb: 'Address, hours and phone as a clean list.', usage: `<VisitList eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}} />` },
  { id: 'ContactCards', label: 'Contact: cards', category: 'Contact', blurb: 'Address, hours and phone each on their own card.', usage: `<ContactCards eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}} />` },
  { id: 'ContactBand', label: 'Contact: dark band', category: 'Contact', blurb: 'A dark band with the details and a light card for the form.', usage: `<ContactBand eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={${FACTS}}><div className="text-sm text-muted-foreground">Your enquiry form goes here.</div></ContactBand>` },

  { id: 'FooterGiant', label: 'Footer: giant name', category: 'Footer', blurb: 'The brand name set huge across the bottom.', usage: `<FooterGiant brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: ${LINKS} }]} note="Made with care in Pune" />` },
  { id: 'FooterSlim', label: 'Footer: slim', category: 'Footer', blurb: 'One quiet line of links and a note.', usage: `<FooterSlim brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: ${LINKS} }]} note="Made with care in Pune" />` },
  { id: 'FooterColumns', label: 'Footer: columns', category: 'Footer', blurb: 'The classic: the name on the left, link columns on the right.', usage: `<FooterColumns brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: ${LINKS} }, { title: 'Visit', links: [{ label: 'Directions', href: '#contact' }, { label: 'Hours', href: '#contact' }] }]} note="Made with care in Pune" />` },
  { id: 'FooterCentered', label: 'Footer: centred', category: 'Footer', blurb: 'Everything centred: name, links and a small note.', usage: `<FooterCentered brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: ${LINKS} }]} note="Made with care in Pune" />` },
  { id: 'FooterSignup', label: 'Footer: with sign-up', category: 'Footer', blurb: 'Links on one side and an email sign-up on the other.', usage: `<FooterSignup brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: ${LINKS} }]} signupTitle="Service reminders" note="Made with care in Pune"><form className="flex gap-2"><input aria-label="Email" placeholder="Your email" className="h-12 min-w-0 flex-1 rounded-lg border border-border bg-background px-4 text-foreground" /><button type="button" className="h-12 rounded-lg bg-primary px-5 font-medium text-primary-foreground">Sign up</button></form></FooterSignup>` },

  { id: 'BeforeAfter', label: 'Before and after', category: 'Clinic and booking', blurb: 'Drag to compare results, one tab per treatment. Shown as sample until real results with consent are added.', usage: `<BeforeAfter eyebrow="Results" title="See the difference" description="Real results from our patients, shared with their consent." pairs={[{ label: 'Whitening', before: <div className="h-full w-full bg-muted" />, after: <div className="h-full w-full bg-secondary" /> }, { label: 'Alignment', before: <div className="h-full w-full bg-muted" />, after: <div className="h-full w-full bg-accent" /> }]} note="Sample pictures. Replace them with your own results." />` },
  { id: 'ProfileCard', label: 'Meet the dentist', category: 'Clinic and booking', blurb: 'A face, a role, how they work and their qualifications. What turns a nervous visitor into a booking.', usage: `<ProfileCard eyebrow="Your dentist" title="Someone who explains first" name="Dr Asha Kulkarni" role="Dentist and clinic owner" bio={['I explain every step before I start and stop whenever you ask.', 'Many of my patients come to me nervous. That is fine.']} credentials={['Fifteen years in practice', 'Member of the dental association']} media={${MEDIA}} />` },
  { id: 'CoverageBlock', label: 'Insurance and payment', category: 'Clinic and booking', blurb: 'What is accepted, how to pay and how a price is given, so nobody has to phone to find out.', usage: `<CoverageBlock eyebrow="Cost" title="Know the cost before we begin" description="A written price comes first, every time." groups={[{ title: 'Insurance', items: ['Most major plans accepted', 'We help with the claim form'] }, { title: 'Ways to pay', items: ['Card, cash or bank transfer', 'Monthly plans for larger treatment'] }, { title: 'Your price', items: ['Written estimate at your first visit', 'Nothing starts until you agree'] }]} note="Plans and prices are examples. Replace them with your own." cta="Book a visit" onCta={() => {}} />` },
  { id: 'TreatmentFinder', label: 'Treatment finder', category: 'Clinic and booking', blurb: 'Find a treatment by what you want fixed, not by its medical name.', usage: `<TreatmentFinder eyebrow="Treatments" title="What would you like help with?" needs={[{ need: 'A tooth that hurts', title: 'Pain relief and repair', text: 'We find the cause, explain it and fix it, often the same day.', meta: 'Same-day appointments' }, { need: 'A brighter smile', title: 'Whitening', text: 'A gentle treatment in the clinic, with a take-home option.', meta: 'About one hour' }, { need: 'Straighter teeth', title: 'Alignment', text: 'Clear aligners or braces, chosen with you after a scan.', meta: 'Free first consultation' }]} cta="Book a visit" onCta={() => {}} />` },
  { id: 'BookingBar', label: 'Booking bar for phones', category: 'Clinic and booking', blurb: 'A book button and a call link fixed to the bottom of a phone screen. Hidden on a computer.', usage: `<BookingBar label="Open until 7pm" cta="Book a visit" onCta={() => {}} phone="+91 90000 00000" />` },
  { id: 'PhotoBand', label: 'Photo band', category: 'Extras', blurb: 'A wide picture strip to break up the page.', usage: `<PhotoBand media={${MEDIA}} caption="Our workshop on a busy morning" />` },
  { id: 'FactTicker', label: 'Fact ticker', category: 'Extras', blurb: 'A moving line of short facts, like opening hours and ratings.', usage: `<FactTicker label="Today" items={['Open until 7pm', 'Same-day repairs', 'Free pickup nearby', 'Fixed prices']} />` },
]

const BLOCK = 'Building blocks' as const
const kit = (id: string, label: string, blurb: string, usage: string): Raw => ({ id, label, category: BLOCK, blurb, usage, from: 'wyber-ui' })
const PAD = (inner: string) => `<div className="mx-auto max-w-4xl p-8">${inner}</div>`

RAW.push(
  kit('Button', 'Button', 'Five looks and three sizes, all on your site colours.', PAD(`<div className="flex flex-wrap items-center gap-3"><Button>Book a service</Button><Button variant="secondary">See prices</Button><Button variant="outline">Call us</Button><Button variant="ghost">Learn more</Button><Button variant="destructive">Cancel booking</Button><Button size="sm">Small</Button><Button size="lg">Large</Button></div>`)),
  kit('Badge', 'Badge', 'Small labels for status, new items or categories.', PAD(`<div className="flex flex-wrap gap-3"><Badge>Open now</Badge><Badge variant="outline">Same day</Badge><Badge variant="solid">New</Badge><Badge variant="destructive">Sold out</Badge></div>`)),
  kit('Card', 'Card', 'A calm container with a border, with an optional lift on hover.', PAD(`<div className="grid gap-4 sm:grid-cols-2"><Card><h3 className="font-semibold">Full service</h3><p className="mt-2 text-sm text-muted-foreground">Brakes, gears and a safety check.</p></Card><Card hover><h3 className="font-semibold">Custom build</h3><p className="mt-2 text-sm text-muted-foreground">Move your pointer here to see it lift.</p></Card></div>`)),
  kit('FeatureCard', 'Feature card', 'An icon, a title and a line, for a list of reasons.', PAD(`<div className="grid gap-4 sm:grid-cols-3"><FeatureCard icon={<span>1</span>} title="Fixed prices" description="You know the cost before we start." /><FeatureCard icon={<span>2</span>} title="Written notes" description="Everything we changed, in plain words." /><FeatureCard icon={<span>3</span>} title="Free pickup" description="We collect from your door nearby." /></div>`)),
  kit('PricingCard', 'Pricing cards', 'Three plans side by side with one highlighted.', PAD(`<div className="grid gap-4 sm:grid-cols-3"><PricingCard name="Basic" price="150" period=" per visit" description="Quick fixes" features={['Puncture repair', 'Air and oil']} /><PricingCard featured name="Full" price="600" period=" per visit" description="Most popular" features={['Brakes and gears', 'Chain care', 'Written safety check']} /><PricingCard name="Custom" price="Quote" period="" description="Your own build" features={['Pick the parts', 'We assemble and tune']} cta="Ask us" /></div>`)),
  kit('TestimonialCard', 'Testimonial card', 'A customer quote with a name and a star rating.', PAD(`<div className="grid gap-4 sm:grid-cols-2"><TestimonialCard quote="They fixed it the same evening and told me exactly what they did." name="Asha Kulkarni" role="Regular customer" rating={5} /><TestimonialCard quote="Fair price and no surprises." name="Rohan Patil" role="Commuter" rating={5} /></div>`)),
  kit('StatBlock', 'Stat block', 'Big numbers for the facts that build trust.', PAD(`<div className="grid gap-6 sm:grid-cols-3"><StatBlock value={12} suffix=" years" label="In the same lane" /><StatBlock value={4800} suffix="+" label="Bicycles repaired" /><StatBlock value={98} suffix="%" label="Come back again" /></div>`)),
  kit('Accordion', 'Accordion', 'Questions that open one at a time.', PAD(`<Accordion items={[{ title: 'How long does a service take?', content: 'Most bicycles are ready the same evening.' }, { title: 'Do you fix electric bicycles?', content: 'Yes, everything except the battery pack.' }, { title: 'Can I get a price first?', content: 'Send a photo for a fixed price.' }]} />`)),
  kit('BentoGrid', 'Bento grid', 'Tiles of different sizes, so one idea can lead.', PAD(`<BentoGrid><BentoCard colSpan={2} title="Full service" description="Brakes, gears, chain and a written check." /><BentoCard title="Pickup" description="Free nearby." /><BentoCard title="Parts" description="Genuine and fitted." /><BentoCard colSpan={2} title="Custom builds" description="Choose every part." /></BentoGrid>`)),
  kit('EmptyState', 'Empty state', 'A friendly message for a list with nothing in it yet.', PAD(`<EmptyState title="No bookings yet" description="When someone books a service it will show up here." action={<Button>Add a booking</Button>} />`)),
  kit('SpotlightCard', 'Spotlight card', 'A card with a soft glow that follows the pointer.', PAD(`<SpotlightCard className="p-8"><h3 className="text-lg font-semibold">Move your pointer across me</h3><p className="mt-2 text-sm text-muted-foreground">A small touch that makes a page feel alive.</p></SpotlightCard>`)),
  kit('GradientBorder', 'Gradient border', 'A thin edge around the one thing to look at.', PAD(`<GradientBorder contentClassName="p-8"><h3 className="text-lg font-semibold">Book before Friday</h3><p className="mt-2 text-sm text-muted-foreground">Two slots left this week.</p></GradientBorder>`)),
  kit('Marquee', 'Marquee', 'A slow scrolling line, for logos or short facts.', PAD(`<Marquee>{['Open until 7pm', 'Same-day repairs', 'Free pickup nearby', 'Fixed prices'].map(t => <span key={t} className="mx-6 text-sm">{t}</span>)}</Marquee>`)),
)

RAW.push(...CATALOG)

// The extra library (src/lib/ui-more): written with its own kinds and credits.
RAW.push(...MORE_META.map(m => ({ id: m.id, label: m.label, category: m.category, blurb: m.blurb, usage: m.usage, from: 'wyber-ui' as const, kinds: m.kinds, credits: m.credits })))

export const GALLERY: GalleryOption[] = RAW

export const GALLERY_CATEGORIES: GalleryCategory[] = ['Video and motion heroes', 'Scroll stories', 'Media', 'Selling and proof', 'Text effects', 'Cards', 'Product showcase', 'App and data', 'Forms', 'AI features', 'Header', 'Hero', 'Features', 'Steps', 'About', 'FAQ', 'Call to action', 'Contact', 'Footer', 'Extras', 'Clinic and booking', 'Building blocks', ...WEB_CATEGORIES].filter(c => RAW.some(o => o.category === c)) as GalleryCategory[]

const LIBRARIES: Record<LibraryName, string> = { 'wyber-sections': '', 'wyber-ui': WYBER_UI_KIT_SOURCE, 'wyber-immersive': WYBER_IMMERSIVE_SOURCE }

/** Every library piece the sample uses, grouped by the file it comes from (a pricing card shows buttons; a form piece uses a helper). */
export function importsFor(option: GalleryOption): { module: LibraryName; names: string[] }[] {
  const own: LibraryName = option.from ?? 'wyber-sections'
  const found = new Map<LibraryName, Set<string>>([[own, new Set([option.id])]])
  for (const m of option.usage.matchAll(/<([A-Z][A-Za-z]+)/g)) {
    const name = m[1]
    if (name === option.id) continue
    const module = (['wyber-ui', 'wyber-immersive'] as const).find(l => LIBRARIES[l].includes(`export function ${name}(`) || LIBRARIES[l].includes(`export function ${name}<`))
    if (!module) continue
    if (!found.has(module)) found.set(module, new Set())
    found.get(module)!.add(name)
  }
  return [...found].map(([module, names]) => ({ module, names: [...names] }))
}

// Colour themes for the previews, so each piece is shown the way it looks on a real, coloured site. A project uses its own colours.
const theme = (bg: string, fg: string, card: string, primary: string, onPrimary: string, secondary: string, muted: string, soft: string, accent: string, border: string) =>
  ':root{--background:' + bg + ';--foreground:' + fg + ';--card:' + card + ';--card-foreground:' + fg + ';--primary:' + primary + ';--primary-foreground:' + onPrimary + ';--secondary:' + secondary + ';--secondary-foreground:' + fg + ';--muted:' + muted + ';--muted-foreground:' + soft + ';--accent:' + accent + ';--accent-foreground:' + onPrimary + ';--border:' + border + ';--input:' + border + ';--ring:' + primary + '}'
// Each palette comes in a light and a dark version, so every design can be checked both ways. A project uses its own colours.
export type PreviewMode = 'light' | 'dark'
export interface PreviewPalette { id: string; label: string; swatch: string; light: string; dark: string }
export const PREVIEW_PALETTES: PreviewPalette[] = [
  { id: 'paper', label: 'Paper', swatch: '#3b5bdb',
    light: theme('40 40% 97%', '220 35% 12%', '0 0% 100%', '225 78% 52%', '0 0% 100%', '16 80% 62%', '40 24% 92%', '220 12% 40%', '160 65% 36%', '40 18% 85%'),
    dark: theme('222 28% 8%', '40 25% 95%', '222 24% 12%', '225 85% 66%', '222 40% 8%', '16 80% 58%', '222 20% 16%', '222 14% 66%', '160 60% 46%', '222 18% 22%') },
  { id: 'ember', label: 'Ember', swatch: '#f26a21',
    light: theme('30 40% 97%', '230 30% 10%', '0 0% 100%', '18 90% 52%', '0 0% 100%', '262 50% 48%', '30 30% 93%', '230 12% 38%', '190 80% 38%', '30 20% 86%'),
    dark: theme('230 28% 8%', '40 30% 96%', '230 24% 12%', '18 92% 58%', '0 0% 100%', '262 55% 42%', '230 20% 17%', '230 14% 68%', '190 85% 48%', '230 18% 22%') },
  { id: 'lagoon', label: 'Lagoon', swatch: '#14b8a6',
    light: theme('190 35% 97%', '200 50% 9%', '0 0% 100%', '172 78% 30%', '0 0% 100%', '215 70% 42%', '190 25% 92%', '200 14% 36%', '40 90% 46%', '190 20% 84%'),
    dark: theme('200 40% 7%', '180 25% 95%', '200 34% 11%', '168 76% 44%', '200 60% 8%', '215 70% 42%', '200 26% 16%', '195 16% 66%', '45 95% 58%', '200 24% 21%') },
]
export const paletteCss = (paletteId: string, mode: PreviewMode) => (PREVIEW_PALETTES.find(x => x.id === paletteId) ?? PREVIEW_PALETTES[0])[mode]
const DARK_BY_DEFAULT: Partial<Record<GalleryCategory, string>> = { 'Video and motion heroes': 'ember', 'Scroll stories': 'lagoon', Media: 'ember', 'Product showcase': 'lagoon', 'AI features': 'lagoon', 'Text effects': 'ember' }
/** The palette and mode a design is first shown in: the immersive ones were made for dark, everything else for light. */
export const defaultLook = (option: GalleryOption): { palette: string; mode: PreviewMode } => {
  const d = DARK_BY_DEFAULT[option.category]
  return d ? { palette: d, mode: 'dark' } : { palette: 'paper', mode: 'light' }
}
export const previewTheme = (option: GalleryOption) => { const l = defaultLook(option); return paletteCss(l.palette, l.mode) }

/** How a design is framed. A small piece (a button, a badge, a loader) is centred on a quiet stage at a realistic size; a section runs the full width at its natural height. */
export type PreviewFrame = 'piece' | 'section'
// Everything that is a widget rather than a full-width page section: shown centred and at its own size.
const PIECE_CATEGORIES = new Set<string>(['Dashboard', 'Tables and lists', 'Charts', 'App navigation', 'Onboarding', 'Settings and billing', 'Messaging and activity', 'Calendar and tasks', 'Commerce and orders', 'Banners and notices', 'Numbers and results', 'App and data', 'Selling and proof', 'AI features', 'Extras', 'Buttons', 'Badges and labels', 'Loaders and progress', 'Avatars and people', 'Building blocks', 'Text effects', 'Cards', 'Forms', 'App forms and inputs', 'Feedback and states', 'Backgrounds'])
// Tiny pieces (a dot, a badge, a 32 px avatar) are shown enlarged on a computer so they can be judged; a phone shows them at their real size.
const ATOM_CATEGORIES = new Set<string>(['Buttons', 'Badges and labels', 'Loaders and progress', 'Avatars and people'])
// A few widgets sit in categories that are otherwise full-width sections.
const PIECE_IDS = new Set<string>(['FAQAccordionIcon', 'ChatBubble', 'AppStoreBadgeRow', 'BrowserFrame', 'TerminalFrame', 'CodeBlock', 'PhoneFrame', 'MasonryGrid'])
export const frameOf = (option: GalleryOption): PreviewFrame => (PIECE_CATEGORIES.has(option.category) || PIECE_IDS.has(option.id) ? 'piece' : 'section')

/** Made for a phone screen (a bar fixed to the bottom of the screen, hidden on a computer): shown at phone width first. */
const PHONE_FIRST = new Set<string>(['BookingBar'])
export const defaultDevice = (option: GalleryOption): 'phone' | 'desktop' => (PHONE_FIRST.has(option.id) ? 'phone' : 'desktop')

// A header or a footer on a blank page looks lost, so it is shown on a page: faint outlines of a headline, some lines and a button.
const PAGE_FILLER = '<div className="mx-auto w-full max-w-5xl px-6 py-24"><div className="h-3 w-24 rounded-full bg-primary/40" /><div className="mt-6 h-10 w-3/4 max-w-2xl rounded-lg bg-foreground/10" /><div className="mt-3 h-10 w-1/2 max-w-md rounded-lg bg-foreground/10" /><div className="mt-8 space-y-3"><div className="h-3 w-full max-w-xl rounded bg-foreground/[0.07]" /><div className="h-3 w-full max-w-lg rounded bg-foreground/[0.07]" /><div className="h-3 w-2/3 max-w-md rounded bg-foreground/[0.07]" /></div><div className="mt-8 h-11 w-40 rounded-lg bg-primary/70" /></div>'

// Sample pictures for the preview: soft, original duotone scenes (no photos, nothing taken from anywhere). A sample writes 'sample-0' to 'sample-5'.
const SAMPLE_TONES: [string, string, string][] = [['#f2c9a0', '#d97a4a', '#fff1e0'], ['#b7d4e8', '#4f86b0', '#eef6fb'], ['#c9dcc0', '#5f8f6a', '#f1f7ee'], ['#d8c3e6', '#7b5fa8', '#f6f0fb'], ['#efd9a3', '#b98a2f', '#fcf6e4'], ['#c3d3d9', '#46717f', '#eef4f6']]
export const sampleArt = (n: number): string => {
  const [a, b, c] = SAMPLE_TONES[n % SAMPLE_TONES.length]
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c + '"/><stop offset="1" stop-color="' + a + '"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><circle cx="' + (560 - n * 40) + '" cy="170" r="110" fill="' + c + '" opacity=".75"/><path d="M0 470 C170 360 300 520 470 430 C610 360 720 400 800 350 L800 600 L0 600Z" fill="' + b + '" opacity=".55"/><path d="M0 540 C150 470 330 590 520 520 C650 470 730 520 800 490 L800 600 L0 600Z" fill="' + b + '" opacity=".85"/></svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}
const withSampleArt = (text: string) => text.replace(/'sample-(\d)'/g, (_m, n) => "'" + sampleArt(Number(n)) + "'")

/** The files the preview needs to show one option: a tiny page that renders it on the site's semantic colours. */
export function previewFilesFor(option: GalleryOption, look?: { palette: string; mode: PreviewMode }): Record<string, { content: string; path: string }> {
  const l = look ?? defaultLook(option)
  const body = withSampleArt(option.usage.replace(/ image="HERO_PHOTO"/g, ''))
  const piece = frameOf(option) === 'piece'
  const onPage = option.category === 'Header' ? '<div>' + body + PAGE_FILLER + '</div>' : option.category === 'Footer' ? '<div className="flex min-h-screen flex-col"><div className="flex-1">' + PAGE_FILLER + '</div>' + body + '</div>' : body
  const stage = piece ? '<div className="flex w-full max-w-3xl justify-center p-6 sm:p-10"><div className="min-w-[min(100%,24rem)] max-w-full' + (ATOM_CATEGORIES.has(option.category) ? ' [zoom:1.6] max-sm:[zoom:1]' : '') + '">' + body + '</div></div>' : onPage
  const app = `import React from 'react'
${importsFor(option).map(i => `import { ${i.names.join(', ')} } from './${i.module}'`).join('\n')}

export default function App() {
  return (
    <main className="${piece ? 'flex min-h-screen items-center justify-center ' : 'min-h-screen '}bg-background text-foreground">
      ${stage}
    </main>
  )
}
`
  return { 'src/App.tsx': { path: 'src/App.tsx', content: app }, 'src/index.css': { path: 'src/index.css', content: paletteCss(l.palette, l.mode) } }
}

/** What to say to the editor's chat to switch a page section to this design. Plain words that name the design. */
export function requestFor(option: GalleryOption): string {
  if (option.from === 'wyber-ui') return `Use the "${option.label}" building block (${option.id} from the Wyber kit) where it fits on my page. Keep all my text, pictures and details exactly as they are.`
  return `Change the ${option.category.toLowerCase()} section to the "${option.label}" design (${option.id} from the Wyber sections). Keep all my text, pictures and details exactly as they are.`
}

export const BROWSE_NOTE = 'Browsing is free. Open Components in the editor to apply one in a click: most pieces cost 2 to 10 credits depending on their size, and a video or scroll design is 20. You pay once per design in a project.'

/** Every option must be a name the sections library really exports. */
export const GALLERY_NAMES_KNOWN = GALLERY.every(o => o.from ? LIBRARIES[o.from].includes(`export function ${o.id}(`) : (WYBER_SECTION_NAMES as readonly string[]).includes(o.id))
