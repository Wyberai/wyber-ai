// The rest of the gallery: our video, scroll and motion sections (lib/wyber-immersive) and the pieces from the UI kit that were built but
// never shown to anyone. Each entry is a piece of page code that runs on its own, so it can be previewed and added as it is.
// HERO_PHOTO marks a picture slot: it becomes a made-for-you photo when added to a project, and a moving background in the gallery.

import type { GalleryCategory } from './component-gallery'

export type CatalogEntry = { id: string; label: string; category: GalleryCategory; blurb: string; usage: string; from: 'wyber-immersive' | 'wyber-ui' }

const im = (id: string, label: string, category: GalleryCategory, blurb: string, usage: string): CatalogEntry => ({ id, label, category, blurb, usage, from: 'wyber-immersive' })
const ui = (id: string, label: string, category: GalleryCategory, blurb: string, usage: string): CatalogEntry => ({ id, label, category, blurb, usage, from: 'wyber-ui' })
const box = (inner: string) => `<div className="mx-auto max-w-4xl p-8 text-foreground">${inner}</div>`

const CTA = `cta={{ label: 'Book a visit', href: '#contact' }} secondary={{ label: 'See our work', href: '#work' }}`
const ITEMS = `[{ title: 'Visit', text: 'We come to you, measure and listen.', meta: 'Day 1' }, { title: 'Plan', text: 'A written plan and a fixed price.', meta: 'Day 3' }, { title: 'Build', text: 'Daily updates while the work happens.', meta: '2 weeks' }, { title: 'Care', text: 'We return after a month to check it.', meta: 'Free' }]`
const SHOTS = `[{ alt: 'Workshop' }, { alt: 'Details' }, { alt: 'Finished work' }, { alt: 'The team' }, { alt: 'Materials' }, { alt: 'On site' }]`
const REVIEWS = `[{ quote: 'They did what they said, on the day they said.', name: 'Sample customer', role: 'Replace with a real review' }, { quote: 'Clear price, no surprises at the end.', name: 'Sample customer', role: 'Replace with a real review' }, { quote: 'I have already sent two friends to them.', name: 'Sample customer', role: 'Replace with a real review' }]`
const PEOPLE = `[{ name: 'Your name', role: 'Founder', bio: 'Tell people why you started and what you care about.' }, { name: 'Team member', role: 'Lead', bio: 'What this person does best, in one or two plain lines.' }, { name: 'Team member', role: 'Support', bio: 'Who customers talk to, and how fast they reply.' }]`

export const CATALOG: CatalogEntry[] = [
  im('VideoHero', 'Video hero', 'Video and motion heroes', 'Your video fills the first screen with the headline over it. A moving background until you add one.', `<VideoHero headline="Work that speaks before we do" sub="Add your own video, or keep the moving background." ${CTA} />`),
  im('CinematicHero', 'Cinematic photo hero', 'Video and motion heroes', 'A full photo that drifts and falls back as you scroll.', `<CinematicHero headline="Made slowly, built to last" sub="One strong picture does the talking." image="HERO_PHOTO" ${CTA} />`),
  im('AmbientHero', 'Ambient light hero', 'Video and motion heroes', 'Slow moving light in your colours. No photo needed.', `<AmbientHero headline="Ideas, switched on" sub="A living first screen that loads instantly." ${CTA} />`),
  im('ScrollExpandHero', 'Expanding screen hero', 'Video and motion heroes', 'The picture grows to fill the screen as you scroll.', `<ScrollExpandHero headline="Step inside" sub="Scroll and the room opens up." image="HERO_PHOTO" cta={{ label: 'Start here', href: '#contact' }} />`),
  im('SlideshowHero', 'Slideshow hero', 'Video and motion heroes', 'Several pictures with their own headlines, changing on their own.', `<SlideshowHero slides={[{ headline: 'Kitchens', sub: 'Planned around how you cook.' }, { headline: 'Wardrobes', sub: 'A place for everything.' }, { headline: 'Studies', sub: 'Quiet corners that work.' }]} cta={{ label: 'Get a quote', href: '#contact' }} />`),
  im('ProductStageHero', 'Product stage hero', 'Video and motion heroes', 'For software: your screen tilts up into view as people scroll.', `<ProductStageHero headline="Your whole day on one screen" sub="Put a screenshot of your product here." ${CTA} />`),
  im('SplitVideoHero', 'Side video hero', 'Video and motion heroes', 'Words on one side, a tall video on the other.', `<SplitVideoHero headline="See it in motion" sub="A short clip beside your promise." ${CTA} />`),
  im('TypeHero', 'Changing word hero', 'Video and motion heroes', 'One enormous word that changes.', `<TypeHero words={['Design.', 'Build.', 'Care.']} sub="Everything for your home from one team." cta={{ label: 'Talk to us', href: '#contact' }} />`),

  im('StackingCards', 'Stacking cards', 'Scroll stories', 'Cards pile up one over another as you scroll.', `<StackingCards title="How we work" items={${ITEMS}} />`),
  im('HorizontalReel', 'Sideways reel', 'Scroll stories', 'Scrolling down moves your work sideways.', `<HorizontalReel title="Recent work" items={${ITEMS}} />`),
  im('PinnedSteps', 'Pinned steps', 'Scroll stories', 'The picture stays and changes as each step passes.', `<PinnedSteps title="From first call to finish" items={${ITEMS}} />`),
  im('ScrollWords', 'Words that light up', 'Scroll stories', 'A paragraph that lights word by word as you read.', `<ScrollWords text="We started because good work should not be a gamble. You get a plan, a price and a date, and then we keep all three." />`),
  im('ParallaxQuote', 'Moving quote', 'Scroll stories', 'One quote over a picture that moves behind it.', `<ParallaxQuote quote="The first people to tell us the real price at the start." name="Sample customer" role="Replace with a real review" image="HERO_PHOTO" />`),
  im('ZoomGallery', 'Zoom-in gallery', 'Scroll stories', 'Pictures grow into place as they appear.', `<ZoomGallery title="A closer look" images={${SHOTS}} />`),

  im('VideoShowcase', 'Video showcase', 'Media', 'A large player for your film, paused when off screen.', `<VideoShowcase title="Watch how it is done" text="Add your video link." />`),
  im('LightboxGallery', 'Photo gallery', 'Media', 'Tap a photo to see it large; arrow keys move.', `<LightboxGallery title="Gallery" images={${SHOTS}} />`),
  im('ExpandStrip', 'Opening panels', 'Media', 'Panels that widen as you point at them.', `<ExpandStrip title="What we do" items={${ITEMS}} />`),
  im('ImageWall', 'Moving photo wall', 'Media', 'Two rows of photos drifting opposite ways.', `<ImageWall title="Work we are proud of" images={${SHOTS}} />`),
  im('CursorList', 'List with floating photo', 'Media', 'A large list where a photo follows the pointer.', `<CursorList title="Services" items={${ITEMS}} />`),

  im('PriceList', 'Price list', 'Selling and proof', 'Your goods grouped like the counter, with how each is sold. Prices only where you give them.', `<PriceList title="What we make" text="Ask at the counter for what is fresh today." groups={[{ name: 'Biscuits', items: [{ name: 'Shrewsbury', unit: '500 g' }, { name: 'Elaichi butter', unit: '500 g' }, { name: 'Nankhatai', unit: '500 g' }, { name: 'Masala khari', unit: '200 g' }] }, { name: 'Cakes and buns', items: [{ name: 'Mawa cake', unit: 'each' }, { name: 'Cream roll', unit: 'each' }, { name: 'Sweet bun', unit: 'each' }, { name: 'Eggless pineapple', unit: 'each' }] }]} />`),
  im('CaseTabs', 'Case studies in tabs', 'Selling and proof', 'Switch between projects, each with its result.', `<CaseTabs title="Results" cases={[{ tab: 'Home', title: 'A family kitchen', text: 'Replace with a real project.', result: '12 days' }, { tab: 'Office', title: 'A studio floor', text: 'Replace with a real project.', result: 'On budget' }]} />`),
  im('PricingSwitch', 'Monthly or yearly pricing', 'Selling and proof', 'Plans with a switch that animates the prices.', `<PricingSwitch title="Simple pricing" plans={[{ name: 'Starter', monthly: '$9', yearly: '$90', features: ['One user', 'Email support'] }, { name: 'Growth', monthly: '$29', yearly: '$290', features: ['Five users', 'Reports', 'Chat support'], featured: true }, { name: 'Scale', monthly: '$79', yearly: '$790', features: ['Unlimited users', 'Priority support'] }]} />`),
  im('ReviewRiver', 'Flowing reviews', 'Selling and proof', 'Two rows of reviews that keep moving and pause on hover.', `<ReviewRiver title="What people say" reviews={${REVIEWS}} />`),
  im('FlipReviews', 'Flip review cards', 'Selling and proof', 'Tap a card to turn it and read.', `<FlipReviews title="From customers" reviews={${REVIEWS}} />`),
  im('CountStats', 'Counting numbers', 'Selling and proof', 'Big numbers that count up as they appear.', `<CountStats title="In numbers (replace with yours)" stats={[{ value: 120, suffix: '+', label: 'Projects' }, { value: 8, label: 'Years' }, { value: 14, label: 'People' }, { value: 48, suffix: 'h', label: 'Reply time' }]} />`),
  im('VersusTable', 'Us and them table', 'Selling and proof', 'A straight comparison, point by point.', `<VersusTable title="Why choose us" us="Us" them="The usual way" rows={[{ feature: 'Fixed price in writing', us: true, them: false }, { feature: 'Daily updates', us: true, them: false }, { feature: 'Warranty', us: '2 years', them: '6 months' }]} />`),
  im('SavingsCalculator', 'Savings calculator', 'Selling and proof', 'A slider that shows what someone would save.', `<SavingsCalculator title="What could you save?" label="Orders a month" min={10} max={1000} start={200} rate={35} resultLabel="Saved every month (check your own rate)" prefix="$" />`),
  im('CountdownBand', 'Offer countdown', 'Selling and proof', 'A clock counting to the date you set.', `<CountdownBand title="Early offer ends in" until="2027-01-15T18:00:00" cta={{ label: 'Claim it', href: '#contact' }} />`),
  im('JoinBand', 'Email sign-up band', 'Selling and proof', 'A moving background with a sign-up box.', `<JoinBand title="Get news first" text="One email a month." />`),
  im('TeamSpotlight', 'Team spotlight', 'Selling and proof', 'Pick a name to meet the person.', `<TeamSpotlight title="Who you will meet" people={${PEOPLE}} />`),
  im('NameRiver', 'Moving names strip', 'Selling and proof', 'Brands, places or services gliding past.', `<NameRiver title="Areas we serve (replace with yours)" names={['North side', 'Old town', 'Lake road', 'Market area', 'East end']} />`),

  ui('TextScramble', 'Decoding text', 'Text effects', 'Letters shuffle into your words.', box(`<TextScramble text="Open for business" as="h2" className="text-4xl font-bold" />`)),
  ui('GradientText', 'Colour sweep text', 'Text effects', 'A colour that slides across a phrase.', box(`<h2 className="text-4xl font-bold">Built for <GradientText>the long run</GradientText></h2>`)),
  ui('Typewriter', 'Typewriter', 'Text effects', 'Types out your lines one after another.', box(`<h2 className="text-3xl font-bold">We <Typewriter text={['repair bikes.', 'sell parts.', 'pick up and drop.']} loop /></h2>`)),
  ui('WordCycler', 'Rotating word', 'Text effects', 'One word in a sentence keeps changing.', box(`<h2 className="text-3xl font-bold">Made for <WordCycler words={['families', 'shops', 'teams']} /></h2>`)),
  ui('SplitFlapCounter', 'Departure-board number', 'Text effects', 'Digits flip into place.', box(`<SplitFlapCounter value={12840} className="text-5xl font-bold" />`)),
  ui('KineticHeadline', 'Springing headline', 'Text effects', 'Words spring into place.', box(`<KineticHeadline text="Fresh every morning" as="h2" className="text-4xl font-bold" />`)),
  ui('HighlightMarker', 'Highlighter', 'Text effects', 'A marker stroke sweeps behind a phrase.', box(`<p className="text-2xl">Delivered <HighlightMarker>the same day</HighlightMarker>, every day.</p>`)),
  ui('TextMaskReveal', 'Sharpening paragraph', 'Text effects', 'Text comes into focus as you scroll.', box(`<TextMaskReveal text="We take on fewer jobs so that each one gets our full attention from start to finish." className="text-2xl" />`)),
  ui('NumberTicker', 'Rolling number', 'Text effects', 'Digits roll like a meter.', box(`<NumberTicker value={4821} fontSize={56} />`)),
  ui('RotatingBadgeText', 'Turning seal', 'Text effects', 'A round badge with turning words.', box(`<RotatingBadgeText text="HAND MADE · CHECKED TWICE · " size={140} />`)),
  ui('SplitTextReveal', 'Rising words', 'Text effects', 'Each word rises into view.', box(`<h2 className="text-3xl font-bold"><SplitTextReveal text="Quietly excellent work" /></h2>`)),

  ui('TiltCard', 'Tilting card', 'Cards', 'Leans toward the pointer.', box(`<TiltCard className="max-w-sm rounded-xl border border-border bg-card p-8"><h3 className="text-xl font-semibold">Featured</h3><p className="mt-2 text-muted-foreground">Move your pointer over me.</p></TiltCard>`)),
  ui('HolographicCard', 'Foil card', 'Cards', 'A shimmering sheen that follows the pointer.', box(`<HolographicCard className="max-w-sm p-8"><h3 className="text-xl font-semibold">Members only</h3><p className="mt-2 text-muted-foreground">For your regulars.</p></HolographicCard>`)),
  ui('ClayCard', 'Soft clay card', 'Cards', 'A friendly raised surface.', box(`<ClayCard className="max-w-sm p-8"><h3 className="text-xl font-semibold">Kids welcome</h3><p className="mt-2 text-muted-foreground">A play corner while you wait.</p></ClayCard>`)),
  ui('FlipCard', 'Flip card', 'Cards', 'Front and back, turning in 3D.', box(`<div className="max-w-sm"><FlipCard height={220} front={<div className="p-8 text-2xl font-bold">Point at me</div>} back={<div className="p-8">The details live on the back.</div>} /></div>`)),
  ui('ExpandableCard', 'Opening card', 'Cards', 'Tap to see more.', box(`<ExpandableCard title="What is included?" summary="Tap to open">Parts, labour and a written note of what changed.</ExpandableCard>`)),
  ui('StackedDepthCards', 'Card deck', 'Cards', 'A card with others peeking behind.', box(`<div className="max-w-sm"><StackedDepthCards><div className="p-8"><h3 className="text-xl font-semibold">Collections</h3><p className="mt-2 text-muted-foreground">New every season.</p></div></StackedDepthCards></div>`)),
  ui('ImageRevealCard', 'Reveal tile', 'Cards', 'The picture opens up on hover.', box(`<div className="max-w-xs"><ImageRevealCard image={<div className="h-full w-full bg-secondary" />} title="Summer range" subtitle="See the pieces" /></div>`)),
  ui('RibbonCard', 'Ribbon card', 'Cards', 'A corner ribbon for the popular one.', box(`<div className="max-w-sm"><RibbonCard ribbonText="Popular"><div className="p-8"><h3 className="text-xl font-semibold">Family plan</h3></div></RibbonCard></div>`)),
  ui('NotchCard', 'Cut-corner card', 'Cards', 'A sharp, technical shape.', box(`<div className="max-w-sm"><NotchCard><div className="p-8"><h3 className="text-xl font-semibold">Specs</h3><p className="mt-2 text-muted-foreground">Built to measure.</p></div></NotchCard></div>`)),
  ui('MasonryGrid', 'Staggered grid', 'Cards', 'Blocks of different heights fitted together.', box(`<MasonryGrid columns={3}><div className="h-32 rounded-lg bg-muted" /><div className="h-48 rounded-lg bg-secondary" /><div className="h-24 rounded-lg bg-muted" /><div className="h-40 rounded-lg bg-muted" /><div className="h-28 rounded-lg bg-secondary" /><div className="h-44 rounded-lg bg-muted" /></MasonryGrid>`)),

  ui('BrowserFrame', 'Browser frame', 'Product showcase', 'Frames a screenshot like a browser window.', box(`<BrowserFrame url="yourproduct.com"><div className="h-56 bg-muted" /></BrowserFrame>`)),
  ui('PhoneFrame', 'Phone frame', 'Product showcase', 'Frames an app screen in a phone.', box(`<div className="mx-auto w-60"><PhoneFrame><div className="h-96 bg-muted" /></PhoneFrame></div>`)),
  ui('TerminalFrame', 'Typing terminal', 'Product showcase', 'Commands typing themselves, for developer tools.', box(`<TerminalFrame lines={['npm install yourtool', { text: 'ready in 1.2s', output: true }]} />`)),
  ui('CodeBlock', 'Code sample', 'Product showcase', 'Code with line numbers and a copy button.', box(`<CodeBlock filename="start.ts" code={'const order = await shop.create()\\nawait order.pay()'} />`)),
  ui('HeroOrbit', 'Orbiting icons', 'Product showcase', 'Icons circling your mark.', box(`<div className="flex justify-center py-16"><HeroOrbit center={<span className="text-2xl font-bold">You</span>} items={[{ icon: <span>A</span> }, { icon: <span>B</span> }, { icon: <span>C</span> }, { icon: <span>D</span> }]} /></div>`)),
  ui('AppStoreBadgeRow', 'App store buttons', 'Product showcase', 'Links to your phone app.', box(`<AppStoreBadgeRow iosHref="#" androidHref="#" />`)),
  ui('ChatBubble', 'Chat messages', 'Product showcase', 'A short conversation, as in a messaging app.', box(`<div className="space-y-3"><ChatBubble message="Is the table free at 8?" variant="received" name="Guest" /><ChatBubble message="Yes, it is yours." variant="sent" name="Us" /></div>`)),

  ui('ProgressRing', 'Progress ring', 'App and data', 'A circle that fills to a number.', box(`<ProgressRing value={72} label="Complete" />`)),
  ui('Sparkline', 'Trend line', 'App and data', 'A tiny chart beside a number.', box(`<Sparkline data={[4, 9, 6, 12, 10, 18, 14]} />`)),
  ui('MiniBarChart', 'Small bar chart', 'App and data', 'Bars for a week at a glance.', box(`<MiniBarChart data={[12, 30, 18, 44, 26]} labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} />`)),
  ui('AvatarStack', 'Overlapping faces', 'App and data', 'Who is on it, at a glance.', box(`<AvatarStack avatars={[{ name: 'Asha K' }, { name: 'Ravi P' }, { name: 'Meena S' }, { name: 'Kiran D' }, { name: 'Lata R' }]} max={4} />`)),
  ui('StickyTable', 'Scrolling table', 'App and data', 'A table whose headings stay put.', box(`<StickyTable columns={[{ key: 'item', label: 'Item' }, { key: 'qty', label: 'Qty' }]} rows={[{ item: 'Rice', qty: 40 }, { item: 'Flour', qty: 25 }, { item: 'Sugar', qty: 18 }]} />`)),
  ui('KanbanCard', 'Task card', 'App and data', 'A card for a board of jobs.', box(`<div className="max-w-xs"><KanbanCard title="Call the supplier" tags={['Today']} assignee={{ name: 'Asha K' }} /></div>`)),
  ui('ScrollTimeline', 'Timeline', 'App and data', 'Steps of an order or a history.', box(`<ScrollTimeline items={[{ title: 'Order placed', date: 'Jan 3' }, { title: 'Packed', date: 'Jan 4' }, { title: 'Delivered', date: 'Jan 5' }]} />`)),
  ui('ComparisonTable', 'Plan features table', 'App and data', 'Which plan has what.', box(`<ComparisonTable plans={['Free', 'Pro', 'Team']} features={[{ name: 'Custom domain', values: [false, true, true] }, { name: 'Reports', values: [false, true, true] }]} highlightIndex={1} />`)),
  ui('StatCounterGrid', 'Dashboard numbers', 'App and data', 'Key figures with change.', box(`<StatCounterGrid columns={3} stats={[{ value: 128, label: 'Orders', delta: 12 }, { value: 46, label: 'New customers', delta: 4 }, { value: 9, label: 'Pending' }]} />`)),
  ui('RatingStars', 'Star rating', 'App and data', 'Show or collect a rating.', box(`<Live initial={4}>{(v, set) => <RatingStars value={v} onChange={set} />}</Live>`)),
  ui('ProgressBar', 'Progress bar', 'App and data', 'How far along something is.', box(`<ProgressBar value={62} />`)),

  ui('OtpInput', 'Code entry boxes', 'Forms', 'Six boxes for a verification code.', box(`<Live initial="">{(v, set) => <OtpInput value={v} onChange={set} />}</Live>`)),
  ui('RangeSlider', 'Value slider', 'Forms', 'Drag to choose an amount.', box(`<Live initial={400}>{(v, set) => <RangeSlider min={0} max={1000} value={v} onChange={set} />}</Live>`)),
  ui('ChipToggleGroup', 'Choice chips', 'Forms', 'Pick several with a tap.', box(`<Live initial={['veg']}>{(v, set) => <ChipToggleGroup options={[{ value: 'veg', label: 'Vegetarian' }, { value: 'jain', label: 'Jain' }, { value: 'vegan', label: 'Vegan' }]} value={v} onChange={set} />}</Live>`)),
  ui('FloatingLabelInput', 'Floating label field', 'Forms', 'The label lifts as you type.', box(`<Live initial="">{(v, set) => <FloatingLabelInput label="Your name" value={v} onChange={set} />}</Live>`)),
  ui('CustomCheckbox', 'Animated checkbox', 'Forms', 'A tick that draws itself.', box(`<Live initial={false}>{(v, set) => <CustomCheckbox checked={v} onChange={set} label="Send me the offer" />}</Live>`)),
  ui('FileDropzone', 'File drop area', 'Forms', 'Drag files in or tap to choose.', box(`<FileDropzone onFiles={() => {}} />`)),
  ui('StepperWizard', 'Step indicator', 'Forms', 'Where someone is in a long form.', box(`<StepperWizard steps={[{ label: 'Details' }, { label: 'Time' }, { label: 'Pay' }]} currentIndex={1} />`)),

  ui('PlanComparisonMatrix', 'Pricing matrix', 'Selling and proof', 'Plans against features.', box(`<PlanComparisonMatrix plans={[{ name: 'Basic', price: '$9' }, { name: 'Pro', price: '$29', featured: true }]} rows={[{ label: 'Users', values: ['1', '5'] }, { label: 'Reports', values: [false, true] }]} />`)),
  ui('FAQAccordionIcon', 'Question list', 'FAQ', 'Questions that open with a turning icon.', box(`<FAQAccordionIcon items={[{ question: 'Do you deliver?', answer: 'Yes, within the city.' }, { question: 'Can I pay online?', answer: 'Yes.' }]} />`)),
  ui('TestimonialWall', 'Review wall', 'Selling and proof', 'Many reviews at once.', box(`<TestimonialWall columns={3} testimonials={[{ quote: 'Replace with a real review.', name: 'Sample', role: 'Customer' }, { quote: 'Replace with a real review.', name: 'Sample', role: 'Customer' }, { quote: 'Replace with a real review.', name: 'Sample', role: 'Customer' }]} />`)),
  ui('ChangelogTimeline', 'What is new', 'Selling and proof', 'Updates by date, for software.', box(`<ChangelogTimeline entries={[{ version: 'v2', date: 'Dec 2026', tag: 'New', description: 'Dark mode.' }, { version: 'v1', date: 'Nov 2026', description: 'First release.' }]} />`)),
  ui('StatsBanner', 'Numbers banner', 'Selling and proof', 'A band of headline figures.', `<StatsBanner stats={[{ value: '10+', label: 'Years (replace)' }, { value: '500', label: 'Customers (replace)' }, { value: '24h', label: 'Reply time' }]} />`),
  ui('CTAGradientBanner', 'Colour call to action', 'Call to action', 'A bright closing band.', box(`<CTAGradientBanner title="Ready when you are" description="No obligation." ctaLabel="Get a quote" />`)),

  ui('ThinkingOrbs', 'Thinking dots', 'AI features', 'Shows an assistant is working.', box(`<ThinkingOrbs label="Searching" />`)),
  ui('AIPlanCard', 'Assistant plan card', 'AI features', 'Steps an assistant is taking.', box(`<AIPlanCard title="Preparing your quote" progress="2/3" steps={[{ label: 'Read the request', status: 'done' }, { label: 'Price the parts', status: 'active' }, { label: 'Send it', status: 'pending' }]} />`)),
  ui('AIAssistantPanel', 'Assistant panel', 'AI features', 'A greeting, suggestions and a box to type in.', box(`<AIAssistantPanel greeting="How can I help?" suggestions={['Opening hours', 'Prices']} onSuggestion={() => {}} onSubmit={() => {}} />`)),
  ui('ReasoningTrace', 'Working steps', 'AI features', 'Shows how an answer was reached.', box(`<ReasoningTrace tabs={['Steps']} items={[{ label: 'Checked stock', done: true }, { label: 'Found a slot', done: true }, { label: 'Writing the reply', done: false }]} />`)),

  ui('MagneticButton', 'Magnetic button', 'Extras', 'A button that leans toward the pointer.', box(`<div className="flex justify-center py-10"><MagneticButton>Book now</MagneticButton></div>`)),
  ui('DraggableCarousel', 'Drag carousel', 'Extras', 'Cards you can fling sideways.', box(`<DraggableCarousel><div className="h-40 w-64 rounded-xl bg-muted" /><div className="h-40 w-64 rounded-xl bg-secondary" /><div className="h-40 w-64 rounded-xl bg-muted" /><div className="h-40 w-64 rounded-xl bg-secondary" /></DraggableCarousel>`)),
]
