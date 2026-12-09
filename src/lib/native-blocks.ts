// Animated components for phone apps, added in one click. Each is one file that uses only React Native itself, so it runs in the in-app
// preview, Expo Go and a store build with nothing to install. Colours come from the app's own theme when it has one.
// No template literals or backticks inside the component sources.

type FileValue = { content?: string; [key: string]: unknown } | string
const text = (v: FileValue | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

import { NATIVE_BLOCKS_MORE } from './native-blocks-more'

export const NATIVE_PRICE = 10

export type NativeBlock = { id: string; label: string; blurb: string; source: string; price?: number }

const RN = (names: string) => `import React, { useEffect, useRef, useState } from 'react'\nimport { ${names} } from 'react-native'\n`
const block = (id: string, label: string, blurb: string, names: string, body: string): NativeBlock => ({ id, label, blurb, source: RN(names) + 'import { C } from \'./colors\'\n\n' + body })

const BASE_BLOCKS: NativeBlock[] = [
  block('MotionHero', 'Moving header', 'A large header whose picture slowly drifts.', 'Animated, ImageBackground, Pressable, Text, View', `export default function MotionHero({ title = 'Welcome back', text = 'Here is what matters today.', button = 'Get started', image, onPress }: { title?: string; text?: string; button?: string; image?: string; onPress?: () => void }) {
  const zoom = useRef(new Animated.Value(1)).current
  const rise = useRef(new Animated.Value(24)).current
  useEffect(() => {
    Animated.loop(Animated.sequence([Animated.timing(zoom, { toValue: 1.18, duration: 9000, useNativeDriver: true }), Animated.timing(zoom, { toValue: 1, duration: 9000, useNativeDriver: true })])).start()
    Animated.spring(rise, { toValue: 0, useNativeDriver: true }).start()
  }, [])
  return (
    <View style={{ height: 260, borderRadius: 20, overflow: 'hidden', backgroundColor: C.accent, marginVertical: 8 }}>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, transform: [{ scale: zoom }] }}>
        {image ? <ImageBackground source={{ uri: image }} style={{ flex: 1 }} /> : <View style={{ position: 'absolute', width: 260, height: 260, borderRadius: 130, right: -60, top: -80, backgroundColor: 'rgba(255,255,255,0.18)' }} />}
      </Animated.View>
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 20, backgroundColor: 'rgba(0,0,0,0.28)' }}>
        <Animated.View style={{ transform: [{ translateY: rise }] }}>
          <Text accessibilityRole="header" style={{ color: '#fff', fontSize: 28, fontWeight: '800' }}>{title}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.85)', marginTop: 6, marginBottom: 14 }}>{text}</Text>
          {onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={{ alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 11 }}><Text style={{ color: '#111', fontWeight: '700' }}>{button}</Text></Pressable> : null}
        </Animated.View>
      </View>
    </View>
  )
}
`),
  block('SlideCards', 'Swipe slides', 'Slides you swipe, with dots that stretch.', 'Animated, ScrollView, Text, View, useWindowDimensions', `export default function SlideCards({ slides = [{ title: 'Fast', text: 'Done in a few taps.' }, { title: 'Clear', text: 'You always know the price.' }, { title: 'Yours', text: 'Your history stays with you.' }] }) {
  const { width } = useWindowDimensions()
  const w = Math.min(width - 48, 420)
  const x = useRef(new Animated.Value(0)).current
  return (
    <View style={{ marginVertical: 8 }}>
      <ScrollView horizontal snapToInterval={w + 12} decelerationRate="fast" showsHorizontalScrollIndicator={false} scrollEventThrottle={16} onScroll={e => x.setValue(e.nativeEvent.contentOffset.x)}>
        {slides.map((s, i) => (
          <View key={i} style={{ width: w, marginRight: 12, padding: 22, minHeight: 150, borderRadius: 18, backgroundColor: i % 2 ? C.card : C.accent, borderWidth: 1, borderColor: C.line, justifyContent: 'flex-end' }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: i % 2 ? C.ink : '#fff' }}>{s.title}</Text>
            <Text style={{ marginTop: 6, color: i % 2 ? C.soft : 'rgba(255,255,255,0.85)' }}>{s.text}</Text>
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 10 }}>
        {slides.map((_, i) => <Animated.View key={i} style={{ height: 7, borderRadius: 4, marginHorizontal: 3, backgroundColor: C.accent, width: x.interpolate({ inputRange: [(i - 1) * (w + 12), i * (w + 12), (i + 1) * (w + 12)], outputRange: [7, 22, 7], extrapolate: 'clamp' }) }} />)}
      </View>
    </View>
  )
}
`),
  block('Onboarding', 'Welcome screens', 'Three first-run screens with Next and Skip.', 'Animated, Pressable, Text, View', `export default function Onboarding({ steps = [{ title: 'Welcome', text: 'Everything in one place.' }, { title: 'Add your first item', text: 'It takes ten seconds.' }, { title: 'You are set', text: 'Come back any time.' }], onDone }: { steps?: { title: string; text: string }[]; onDone?: () => void }) {
  const [at, setAt] = useState(0)
  const [closed, setClosed] = useState(false)
  const fade = useRef(new Animated.Value(1)).current
  const go = (next: number) => {
    if (next >= steps.length) { setClosed(true); if (onDone) onDone(); return }
    Animated.timing(fade, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => { setAt(next); Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start() })
  }
  if (closed) return null
  return (
    <View style={{ backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 22, marginVertical: 8 }}>
      <Animated.View style={{ opacity: fade, minHeight: 90 }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{steps[at].title}</Text>
        <Text style={{ color: C.soft, marginTop: 8 }}>{steps[at].text}</Text>
      </Animated.View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
        <Pressable accessibilityRole="button" onPress={() => go(steps.length)}><Text style={{ color: C.soft }}>Skip</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => go(at + 1)} style={{ backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 11 }}><Text style={{ color: '#fff', fontWeight: '700' }}>{at === steps.length - 1 ? 'Done' : 'Next'}</Text></Pressable>
      </View>
    </View>
  )
}
`),
  block('StoryCircles', 'Story circles', 'A row of round highlights that open.', 'Pressable, ScrollView, Text, View', `export default function StoryCircles({ stories = [{ name: 'New', note: 'Fresh arrivals this week.' }, { name: 'Offers', note: 'Today only: ask at the counter.' }, { name: 'Tips', note: 'Keep it dry and it lasts longer.' }, { name: 'Team', note: 'Meet the people behind it.' }] }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <View style={{ marginVertical: 8 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {stories.map((s, i) => (
          <Pressable key={i} accessibilityRole="button" onPress={() => setOpen(open === i ? null : i)} style={{ alignItems: 'center', marginRight: 14 }}>
            <View style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 3, borderColor: open === i ? C.line : C.accent, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card }}><Text style={{ fontSize: 22, fontWeight: '800', color: C.accent }}>{s.name.charAt(0)}</Text></View>
            <Text style={{ marginTop: 5, fontSize: 12, color: C.ink }}>{s.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {open !== null ? <View style={{ marginTop: 10, padding: 16, borderRadius: 14, backgroundColor: C.accent }}><Text style={{ color: '#fff', fontWeight: '600' }}>{stories[open].note}</Text></View> : null}
    </View>
  )
}
`),
  block('CountUpStats', 'Counting numbers', 'Key figures that count up.', 'Text, View', `function Count({ to }: { to: number }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    let step = 0
    const id = setInterval(() => { step += 1; setN(Math.round(to * (1 - Math.pow(1 - step / 30, 3)))); if (step >= 30) clearInterval(id) }, 30)
    return () => clearInterval(id)
  }, [to])
  return <Text style={{ fontSize: 28, fontWeight: '800', color: C.ink }}>{n}</Text>
}
export default function CountUpStats({ stats = [{ label: 'Orders', value: 128 }, { label: 'Customers', value: 46 }, { label: 'Pending', value: 9 }] }) {
  return (
    <View style={{ flexDirection: 'row', marginVertical: 8 }}>
      {stats.map((s, i) => <View key={s.label} style={{ flex: 1, marginLeft: i ? 8 : 0, padding: 14, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}><Count to={s.value} /><Text style={{ color: C.soft, fontSize: 12 }}>{s.label}</Text></View>)}
    </View>
  )
}
`),
  block('GoalBars', 'Goal bars', 'Progress bars that fill in.', 'Animated, Text, View', `function Bar({ label, value }: { label: string; value: number }) {
  const w = useRef(new Animated.Value(0)).current
  useEffect(() => { Animated.timing(w, { toValue: value, duration: 900, useNativeDriver: false }).start() }, [value])
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}><Text style={{ color: C.ink, fontWeight: '600' }}>{label}</Text><Text style={{ color: C.soft }}>{value}%</Text></View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: C.line, overflow: 'hidden' }}><Animated.View style={{ height: 10, backgroundColor: C.accent, width: w.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }} /></View>
    </View>
  )
}
export default function GoalBars({ goals = [{ label: 'This week', value: 72 }, { label: 'This month', value: 45 }, { label: 'Follow-ups', value: 90 }] }) {
  return <View style={{ marginVertical: 8 }}>{goals.map(g => <Bar key={g.label} label={g.label} value={g.value} />)}</View>
}
`),
  block('BarChart', 'Animated bar chart', 'A week at a glance, bars growing in.', 'Animated, Text, View', `export default function BarChart({ values = [12, 30, 18, 44, 26, 38, 22], labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] }) {
  const grow = useRef(new Animated.Value(0)).current
  useEffect(() => { Animated.spring(grow, { toValue: 1, useNativeDriver: false, friction: 7 }).start() }, [])
  const top = Math.max(1, ...values)
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 150, marginVertical: 8, padding: 12, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}>
      {values.map((v, i) => (
        <View key={i} style={{ flex: 1, alignItems: 'center' }}>
          <Animated.View style={{ width: 16, borderRadius: 6, backgroundColor: C.accent, height: grow.interpolate({ inputRange: [0, 1], outputRange: [2, (v / top) * 104] }) }} />
          <Text style={{ marginTop: 6, fontSize: 11, color: C.soft }}>{labels[i]}</Text>
        </View>
      ))}
    </View>
  )
}
`),
  block('StreakWeek', 'Streak week', 'Tap a day to mark it done.', 'Pressable, Text, View', `export default function StreakWeek({ days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] }) {
  const [done, setDone] = useState<boolean[]>(days.map((_, i) => i < 3))
  return (
    <View style={{ marginVertical: 8, padding: 14, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 10 }}>{done.filter(Boolean).length} of {days.length} this week</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {days.map((d, i) => <Pressable key={i} accessibilityRole="checkbox" accessibilityState={{ checked: done[i] }} onPress={() => setDone(done.map((v, j) => (j === i ? !v : v)))} style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: done[i] ? C.accent : C.line }}><Text style={{ color: done[i] ? '#fff' : C.soft, fontWeight: '700' }}>{done[i] ? '✓' : d}</Text></Pressable>)}
      </View>
    </View>
  )
}
`),
  block('Questions', 'Opening questions', 'Questions that open one at a time.', 'LayoutAnimation, Pressable, Text, View', `export default function Questions({ items = [{ q: 'Do you deliver?', a: 'Yes, within the city.' }, { q: 'How do I pay?', a: 'Cash or online.' }] }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <View style={{ marginVertical: 8 }}>
      {items.map((item, i) => (
        <Pressable key={i} accessibilityRole="button" accessibilityState={{ expanded: open === i }} onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOpen(open === i ? null : i) }} style={{ padding: 15, borderRadius: 14, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.ink, fontWeight: '700', flex: 1 }}>{item.q}</Text><Text style={{ color: C.accent, fontSize: 18 }}>{open === i ? '−' : '+'}</Text></View>
          {open === i ? <Text style={{ color: C.soft, marginTop: 8 }}>{item.a}</Text> : null}
        </Pressable>
      ))}
    </View>
  )
}
`),
  block('PlanCards', 'Plan picker', 'Plans to choose between, with a lift.', 'Pressable, Text, View', `export default function PlanCards({ plans = [{ name: 'Monthly', price: '199', note: 'Cancel any time' }, { name: 'Yearly', price: '1,999', note: 'Two months free' }], onChoose }: { plans?: { name: string; price: string; note: string }[]; onChoose?: (name: string) => void }) {
  const [at, setAt] = useState(plans.length - 1)
  return (
    <View style={{ marginVertical: 8 }}>
      {plans.map((p, i) => (
        <Pressable key={p.name} accessibilityRole="radio" accessibilityState={{ checked: at === i }} onPress={() => { setAt(i); if (onChoose) onChoose(p.name) }} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, borderRadius: 16, marginBottom: 10, backgroundColor: C.card, borderWidth: at === i ? 2 : 1, borderColor: at === i ? C.accent : C.line, transform: [{ scale: at === i ? 1.02 : 1 }] }}>
          <View><Text style={{ color: C.ink, fontWeight: '800', fontSize: 17 }}>{p.name}</Text><Text style={{ color: C.soft, fontSize: 12 }}>{p.note}</Text></View>
          <Text style={{ color: at === i ? C.accent : C.ink, fontWeight: '800', fontSize: 22 }}>{p.price}</Text>
        </Pressable>
      ))}
    </View>
  )
}
`),
  block('ReviewSlider', 'Review slider', 'Reviews that change on their own.', 'Animated, Text, View', `export default function ReviewSlider({ reviews = [{ quote: 'Replace with a real review from a customer.', name: 'Sample' }, { quote: 'Another real review goes here.', name: 'Sample' }] }) {
  const [at, setAt] = useState(0)
  const fade = useRef(new Animated.Value(1)).current
  useEffect(() => {
    const id = setInterval(() => Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => { setAt(a => (a + 1) % reviews.length); Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }).start() }), 4200)
    return () => clearInterval(id)
  }, [reviews.length])
  return (
    <View style={{ marginVertical: 8, padding: 20, borderRadius: 18, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}>
      <Animated.View style={{ opacity: fade }}><Text style={{ color: C.accent, letterSpacing: 3 }}>★★★★★</Text><Text style={{ color: C.ink, fontSize: 17, marginTop: 8 }}>{reviews[at].quote}</Text><Text style={{ color: C.soft, marginTop: 8 }}>{reviews[at].name}</Text></Animated.View>
    </View>
  )
}
`),
  block('OfferCountdown', 'Offer countdown', 'A clock counting to your date.', 'Text, View', `export default function OfferCountdown({ title = 'Early offer ends in', until = '2027-01-15T18:00:00' }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  const left = Math.max(0, new Date(until).getTime() - now)
  const parts: [string, number][] = [['days', Math.floor(left / 86400000)], ['hrs', Math.floor(left / 3600000) % 24], ['min', Math.floor(left / 60000) % 60], ['sec', Math.floor(left / 1000) % 60]]
  return (
    <View style={{ marginVertical: 8, padding: 18, borderRadius: 18, backgroundColor: C.accent }}>
      <Text style={{ color: '#fff', fontWeight: '700', marginBottom: 10 }}>{left ? title : 'This offer has ended'}</Text>
      <View style={{ flexDirection: 'row' }}>{parts.map(([name, n]) => <View key={name} style={{ flex: 1, alignItems: 'center' }}><Text style={{ color: '#fff', fontSize: 26, fontWeight: '800' }}>{n < 10 ? '0' + n : n}</Text><Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11 }}>{name}</Text></View>)}</View>
    </View>
  )
}
`),
  block('ActionMenu', 'Pop-out actions', 'One button that fans out into actions.', 'Animated, Pressable, Text, View', `export default function ActionMenu({ actions = ['Call us', 'New booking', 'Share'], onPick }: { actions?: string[]; onPick?: (action: string) => void }) {
  const [open, setOpen] = useState(false)
  const spring = useRef(new Animated.Value(0)).current
  useEffect(() => { Animated.spring(spring, { toValue: open ? 1 : 0, useNativeDriver: true, friction: 6 }).start() }, [open])
  return (
    <View style={{ alignItems: 'flex-end', marginVertical: 8 }}>
      {open ? actions.map((a, i) => (
        <Animated.View key={a} style={{ opacity: spring, transform: [{ translateY: spring.interpolate({ inputRange: [0, 1], outputRange: [20 * (actions.length - i), 0] }) }], marginBottom: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => { setOpen(false); if (onPick) onPick(a) }} style={{ backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 }}><Text style={{ color: C.ink, fontWeight: '600' }}>{a}</Text></Pressable>
        </Animated.View>
      )) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Close actions' : 'Open actions'} onPress={() => setOpen(!open)} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.Text style={{ color: '#fff', fontSize: 28, transform: [{ rotate: spring.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }] }}>+</Animated.Text>
      </Pressable>
    </View>
  )
}
`),
  block('SlidingTabs', 'Sliding tabs', 'A switch with a pill that slides.', 'Animated, Pressable, Text, View', `export default function SlidingTabs({ tabs = ['Today', 'Week', 'Month'], onChange }: { tabs?: string[]; onChange?: (tab: string) => void }) {
  const [at, setAt] = useState(0)
  const [width, setWidth] = useState(0)
  const x = useRef(new Animated.Value(0)).current
  const each = width / tabs.length
  useEffect(() => { Animated.spring(x, { toValue: at * each, useNativeDriver: true }).start() }, [at, each])
  return (
    <View onLayout={e => setWidth(e.nativeEvent.layout.width - 8)} style={{ flexDirection: 'row', backgroundColor: C.line, borderRadius: 14, padding: 4, marginVertical: 8 }}>
      <Animated.View style={{ position: 'absolute', top: 4, bottom: 4, left: 4, width: each, borderRadius: 11, backgroundColor: C.card, transform: [{ translateX: x }] }} />
      {tabs.map((t, i) => <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: at === i }} onPress={() => { setAt(i); if (onChange) onChange(t) }} style={{ flex: 1, alignItems: 'center', paddingVertical: 9 }}><Text style={{ color: at === i ? C.ink : C.soft, fontWeight: '700' }}>{t}</Text></Pressable>)}
    </View>
  )
}
`),
  block('Timeline', 'Order timeline', 'Steps down a line, the current one pulsing.', 'Animated, Text, View', `export default function Timeline({ steps = ['Order placed', 'Packed', 'On the way', 'Delivered'], current = 2 }) {
  const pulse = useRef(new Animated.Value(1)).current
  useEffect(() => { Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 1.5, duration: 700, useNativeDriver: true }), Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true })])).start() }, [])
  return (
    <View style={{ marginVertical: 8 }}>
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', alignItems: 'flex-start', minHeight: 44 }}>
          <View style={{ alignItems: 'center', width: 28 }}>
            <Animated.View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: i <= current ? C.accent : C.line, transform: [{ scale: i === current ? pulse : 1 }] }} />
            {i < steps.length - 1 ? <View style={{ width: 2, height: 30, marginTop: 2, backgroundColor: i < current ? C.accent : C.line }} /> : null}
          </View>
          <Text style={{ color: i <= current ? C.ink : C.soft, fontWeight: i === current ? '800' : '500', marginTop: -3 }}>{s}</Text>
        </View>
      ))}
    </View>
  )
}
`),
  block('ShimmerList', 'Loading shimmer', 'Soft placeholders while things load.', 'Animated, View', `export default function ShimmerList({ rows = 3 }) {
  const glow = useRef(new Animated.Value(0.35)).current
  useEffect(() => { Animated.loop(Animated.sequence([Animated.timing(glow, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(glow, { toValue: 0.35, duration: 700, useNativeDriver: true })])).start() }, [])
  return (
    <View style={{ marginVertical: 8 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Animated.View key={i} style={{ flexDirection: 'row', opacity: glow, marginBottom: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.line }} />
          <View style={{ flex: 1, marginLeft: 12, justifyContent: 'center' }}><View style={{ height: 12, borderRadius: 6, backgroundColor: C.line, width: '70%' }} /><View style={{ height: 10, borderRadius: 5, backgroundColor: C.line, width: '45%', marginTop: 8 }} /></View>
        </Animated.View>
      ))}
    </View>
  )
}
`),
  block('NewsTicker', 'News ticker', 'A line of short notes gliding past.', 'Animated, Text, View', `export default function NewsTicker({ items = ['Open until 7pm', 'Same-day service', 'Free pickup nearby'] }) {
  const x = useRef(new Animated.Value(0)).current
  const [width, setWidth] = useState(0)
  useEffect(() => { if (!width) return; x.setValue(0); Animated.loop(Animated.timing(x, { toValue: -width, duration: width * 28, useNativeDriver: true, easing: t => t })).start() }, [width])
  const line = items.join('   •   ') + '   •   '
  return (
    <View style={{ overflow: 'hidden', backgroundColor: C.accent, borderRadius: 12, paddingVertical: 10, marginVertical: 8 }}>
      <Animated.View style={{ flexDirection: 'row', width: 4000, transform: [{ translateX: x }] }}>
        <Text numberOfLines={1} onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ color: '#fff', fontWeight: '700' }}>{line}</Text>
        <Text numberOfLines={1} style={{ color: '#fff', fontWeight: '700' }}>{line}</Text>
      </Animated.View>
    </View>
  )
}
`),
  block('FlipOffer', 'Flip offer card', 'Tap to turn it and see the offer.', 'Animated, Pressable, Text', `export default function FlipOffer({ front = 'Tap for your offer', back = 'Show this at the counter for 10% off.' }) {
  const [turned, setTurned] = useState(false)
  const turn = useRef(new Animated.Value(0)).current
  useEffect(() => { Animated.spring(turn, { toValue: turned ? 1 : 0, useNativeDriver: true, friction: 8 }).start() }, [turned])
  return (
    <Pressable accessibilityRole="button" onPress={() => setTurned(!turned)} style={{ marginVertical: 8 }}>
      <Animated.View style={{ height: 130, borderRadius: 18, backgroundColor: turned ? C.card : C.accent, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', padding: 16, transform: [{ rotateY: turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '90deg', '0deg'] }) }] }}>
        <Text style={{ color: turned ? C.ink : '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center' }}>{turned ? back : front}</Text>
      </Animated.View>
    </Pressable>
  )
}
`),
  block('RateUs', 'Star rating', 'Stars that bounce when tapped.', 'Animated, Pressable, Text, View', `export default function RateUs({ question = 'How was your visit?', onRate }: { question?: string; onRate?: (stars: number) => void }) {
  const [stars, setStars] = useState(0)
  const bounce = useRef(new Animated.Value(1)).current
  const rate = (n: number) => { setStars(n); bounce.setValue(1.35); Animated.spring(bounce, { toValue: 1, useNativeDriver: true, friction: 4 }).start(); if (onRate) onRate(n) }
  return (
    <View style={{ marginVertical: 8, padding: 18, borderRadius: 18, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, alignItems: 'center' }}>
      <Text style={{ color: C.ink, fontWeight: '700', marginBottom: 10 }}>{stars ? 'Thank you' : question}</Text>
      <View style={{ flexDirection: 'row' }}>{[1, 2, 3, 4, 5].map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={n + ' stars'} onPress={() => rate(n)}><Animated.Text style={{ fontSize: 34, paddingHorizontal: 4, color: n <= stars ? C.accent : C.line, transform: [{ scale: n === stars ? bounce : 1 }] }}>★</Animated.Text></Pressable>)}</View>
    </View>
  )
}
`),
  block('FilterChips', 'Filter chips', 'Chips to narrow a list.', 'Pressable, ScrollView, Text', `export default function FilterChips({ options = ['All', 'Today', 'Pending', 'Paid', 'Overdue'], onChange }: { options?: string[]; onChange?: (picked: string) => void }) {
  const [at, setAt] = useState(options[0])
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
      {options.map(o => <Pressable key={o} accessibilityRole="button" accessibilityState={{ selected: at === o }} onPress={() => { setAt(o); if (onChange) onChange(o) }} style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, marginRight: 8, backgroundColor: at === o ? C.accent : C.card, borderWidth: 1, borderColor: at === o ? C.accent : C.line }}><Text style={{ color: at === o ? '#fff' : C.ink, fontWeight: '600' }}>{o}</Text></Pressable>)}
    </ScrollView>
  )
}
`),
]

export const NATIVE_BLOCKS: NativeBlock[] = [...BASE_BLOCKS, ...NATIVE_BLOCKS_MORE]
export const nativePrice = (b?: NativeBlock) => b?.price ?? NATIVE_PRICE

const colours = (hasTheme: boolean) => hasTheme
  ? "import { theme } from '../../theme'\n// The app's own colours.\nexport const C = { ink: theme.text, soft: theme.text, card: theme.surface, accent: theme.accent, line: theme.border }\n"
  : "export const C = { ink: '#14161a', soft: '#5c6470', card: '#ffffff', accent: '#2563eb', line: '#e3e6ea' }\n"

export type NativeResult = { ok: true; written: Record<string, string>; note: string } | { ok: false; reason: string }

/** Just before the screen wrapper closes, or the top of it when there is no clear end. */
function endOf(source: string): number {
  const close = /^[ \t]*<\/(Screen|ScrollView)>/m.exec(source.slice(placeIn(source)))
  return close ? placeIn(source) + close.index : placeIn(source)
}

/** The top of the home screen's scrolling area. */
function placeIn(source: string): number {
  // The screen wrapper first; a sideways row is never the right place.
  const open = /^[ \t]*<Screen\b[^\n]*(?<!\/)>[ \t]*\r?\n/m.exec(source) ?? /^[ \t]*<ScrollView\b(?![^\n]*horizontal)[^\n]*(?<!\/)>[ \t]*\r?\n/m.exec(source)
  return open ? open.index + open[0].length : -1
}

export function addNativeBlock(files: Record<string, FileValue>, id: string, appName = ''): NativeResult {
  const picked = NATIVE_BLOCKS.find(b => b.id === id)
  if (!picked) return { ok: false, reason: 'That component was not found.' }
  if (!('App.tsx' in files)) return { ok: false, reason: 'These can be added once your phone app is built.' }
  const target = ['screens/Home.tsx', 'screens/HomeScreen.tsx', 'src/screens/Home.tsx', 'src/screens/HomeScreen.tsx', 'App.tsx'].find(p => placeIn(text(files[p])) >= 0)
  if (!target) return { ok: false, reason: 'Your home screen was written specially, so this cannot be placed by a button. Ask the chat to add it.' }

  const root = target.startsWith('src/') ? 'src/' : ''
  const up = '../'.repeat(target.split('/').length - 1) || './'
  const path = `${root}components/blocks/${id}.tsx`
  let source = text(files[target])
  const written: Record<string, string> = { [path]: picked.source }
  const palette = `${root}components/blocks/colors.ts`
  if (!(palette in files)) written[palette] = colours(root === '' && /accent:/.test(text(files['theme.ts'])) && /surface:/.test(text(files['theme.ts'])))
  if (new RegExp(`<${id}(?![A-Za-z0-9_])`).test(source)) return { ok: false, reason: 'That one is already on your home screen.' }
  if (new RegExp(`(function|const|class)\\s+${id}\\b`).test(source)) return { ok: false, reason: `Your screen already has its own "${id}", so nothing was changed.` }

  // The header belongs at the top; everything else goes at the end, under what the app is for.
  const at = id === 'MotionHero' ? placeIn(source) : endOf(source)
  const name = appName.replace(/["\\{}<>]/g, '').trim().slice(0, 40)
  const tag = id === 'MotionHero' && name ? `<${id} title="${name}" text="" />` : `<${id} />`
  source = source.slice(0, at) + `        ${tag}\n` + source.slice(at)
  source = `import ${id} from '${up === './' ? './' : up}components/blocks/${id}'\n` + source
  written[target] = source
  return { ok: true, written, note: 'Added to your home screen. It shows example words: ask the chat to put in your own.' }
}
