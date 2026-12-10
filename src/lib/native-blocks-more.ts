// More phone blocks, each one React Native file, priced 2 to 10 credits by size. Colours come from the app's own theme (C.accent, C.card, C.ink, C.soft, C.line).
// No template literals or backticks inside the component sources.

export type MoreNativeBlock = { id: string; label: string; blurb: string; source: string; price: number }

const mk = (id: string, label: string, blurb: string, price: number, names: string, body: string): MoreNativeBlock => ({
  id, label, blurb, price,
  source: "import React, { useEffect, useRef, useState } from 'react'\nimport { " + names + " } from 'react-native'\nimport { C } from './colors'\n\n" + body,
})

export const NATIVE_BLOCKS_MORE: MoreNativeBlock[] = [
  mk('StatTiles', 'Number tiles', 'Two or three big numbers side by side, like today and this week.', 3, 'Text, View', `export default function StatTiles({ items = [{ label: 'Today', value: '12' }, { label: 'This week', value: '68' }, { label: 'Pending', value: '4' }] }: { items?: { label: string; value: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', marginVertical: 8 }}>
      {items.map((s, i) => (
        <View key={i} style={{ flex: 1, marginLeft: i ? 10 : 0, padding: 14, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: C.ink }}>{s.value}</Text>
          <Text style={{ marginTop: 2, color: C.soft }}>{s.label}</Text>
        </View>
      ))}
    </View>
  )
}
`),
  mk('SectionTitle', 'Section heading', 'A heading with a small See all link on the right.', 2, 'Pressable, Text, View', `export default function SectionTitle({ title = 'Popular today', action = 'See all', onPress }: { title?: string; action?: string; onPress?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 8 }}>
      <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '800', color: C.ink }}>{title}</Text>
      {onPress ? <Pressable accessibilityRole="button" onPress={onPress} hitSlop={10}><Text style={{ color: C.accent, fontWeight: '700' }}>{action}</Text></Pressable> : null}
    </View>
  )
}
`),
  mk('ChipRow', 'Filter chips', 'A row of chips you scroll sideways; the chosen one is filled.', 3, 'Pressable, ScrollView, Text', `export default function ChipRow({ items = ['All', 'Open', 'Done', 'Late'], onChange }: { items?: string[]; onChange?: (v: string) => void }) {
  const [on, setOn] = useState(items[0])
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
      {items.map(t => (
        <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected: on === t }} onPress={() => { setOn(t); onChange && onChange(t) }} style={{ marginRight: 8, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: on === t ? C.accent : C.line, backgroundColor: on === t ? C.accent : C.card }}>
          <Text style={{ fontWeight: '700', color: on === t ? '#fff' : C.ink }}>{t}</Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}
`),
  mk('ListRowAction', 'List with a tap row', 'Rows with a title, a line under it and an arrow; each one can be pressed.', 4, 'Pressable, Text, View', `export default function ListRowAction({ rows = [{ title: 'Order 1042', note: 'Out for delivery' }, { title: 'Order 1041', note: 'Delivered' }, { title: 'Order 1040', note: 'Delivered' }], onPress }: { rows?: { title: string; note?: string }[]; onPress?: (i: number) => void }) {
  return (
    <View style={{ borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, overflow: 'hidden', marginVertical: 8 }}>
      {rows.map((r, i) => (
        <Pressable key={i} accessibilityRole="button" onPress={() => onPress && onPress(i)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{r.title}</Text>
            {r.note ? <Text style={{ marginTop: 2, color: C.soft }}>{r.note}</Text> : null}
          </View>
          <Text style={{ color: C.soft, fontSize: 20 }}>{'>'}</Text>
        </Pressable>
      ))}
    </View>
  )
}
`),
  mk('SegmentSwitch', 'Two or three way switch', 'A pill that switches between views, with the chosen one sliding.', 4, 'Animated, Pressable, Text, View', `export default function SegmentSwitch({ items = ['Day', 'Week', 'Month'], onChange }: { items?: string[]; onChange?: (i: number) => void }) {
  const [on, setOn] = useState(0)
  const [w, setW] = useState(0)
  const x = useRef(new Animated.Value(0)).current
  const seg = w / items.length
  const go = (i: number) => { setOn(i); onChange && onChange(i); Animated.spring(x, { toValue: i * seg, useNativeDriver: true }).start() }
  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width - 8)} style={{ flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: C.line, marginVertical: 8 }}>
      {w > 0 ? <Animated.View style={{ position: 'absolute', top: 4, left: 4, width: seg, height: '100%', borderRadius: 11, backgroundColor: C.card, transform: [{ translateX: x }] }} /> : null}
      {items.map((t, i) => (
        <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected: on === i }} onPress={() => go(i)} style={{ flex: 1, paddingVertical: 10, alignItems: 'center' }}>
          <Text style={{ fontWeight: '700', color: on === i ? C.ink : C.soft }}>{t}</Text>
        </Pressable>
      ))}
    </View>
  )
}
`),
  mk('QuantityStepper', 'Quantity stepper', 'Minus and plus buttons around a number, never below one.', 2, 'Pressable, Text, View', `export default function QuantityStepper({ start = 1, max = 20, onChange }: { start?: number; max?: number; onChange?: (n: number) => void }) {
  const [n, setN] = useState(start)
  const set = (v: number) => { const k = Math.max(1, Math.min(max, v)); setN(k); onChange && onChange(k) }
  const b = { width: 40, height: 40, borderRadius: 20, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginVertical: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Fewer" onPress={() => set(n - 1)} style={b}><Text style={{ fontSize: 20, color: C.ink }}>-</Text></Pressable>
      <Text style={{ minWidth: 44, textAlign: 'center', fontSize: 18, fontWeight: '800', color: C.ink }}>{n}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="More" onPress={() => set(n + 1)} style={b}><Text style={{ fontSize: 20, color: C.ink }}>+</Text></Pressable>
    </View>
  )
}
`),
  mk('ProgressRing', 'Progress bar with a label', 'A rounded bar that fills to a value, with the percent beside it.', 3, 'Animated, Text, View', `export default function ProgressRing({ label = 'Profile complete', value = 70 }: { label?: string; value?: number }) {
  const w = useRef(new Animated.Value(0)).current
  useEffect(() => { Animated.timing(w, { toValue: value, duration: 900, useNativeDriver: false }).start() }, [value])
  return (
    <View style={{ marginVertical: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={{ color: C.ink, fontWeight: '700' }}>{label}</Text>
        <Text style={{ color: C.soft }}>{value}%</Text>
      </View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: value }} style={{ height: 10, borderRadius: 5, backgroundColor: C.line, overflow: 'hidden' }}>
        <Animated.View style={{ height: 10, borderRadius: 5, backgroundColor: C.accent, width: w.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }} />
      </View>
    </View>
  )
}
`),
  mk('EmptyState', 'Nothing here yet', 'A calm message with a button for when a list is empty.', 3, 'Pressable, Text, View', `export default function EmptyState({ title = 'Nothing here yet', text = 'When you add your first one it will show up here.', action = 'Add one', onPress }: { title?: string; text?: string; action?: string; onPress?: () => void }) {
  return (
    <View style={{ alignItems: 'center', padding: 32, marginVertical: 8 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.line, marginBottom: 16 }} />
      <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '800', color: C.ink }}>{title}</Text>
      <Text style={{ marginTop: 6, textAlign: 'center', color: C.soft }}>{text}</Text>
      {onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={{ marginTop: 18, backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12 }}><Text style={{ color: '#fff', fontWeight: '700' }}>{action}</Text></Pressable> : null}
    </View>
  )
}
`),
  mk('SearchField', 'Search box', 'A search box that filters a short list as you type.', 5, 'Text, TextInput, View', `export default function SearchField({ items = ['Chain oil', 'Brake pads', 'Inner tube', 'Bell', 'Helmet'] }: { items?: string[] }) {
  const [q, setQ] = useState('')
  const found = items.filter(i => i.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <View style={{ marginVertical: 8 }}>
      <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={C.soft} accessibilityLabel="Search" style={{ height: 46, borderRadius: 14, paddingHorizontal: 14, color: C.ink, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }} />
      {found.map(i => <Text key={i} style={{ paddingVertical: 12, color: C.ink, borderBottomWidth: 1, borderBottomColor: C.line }}>{i}</Text>)}
      {found.length === 0 ? <Text style={{ paddingVertical: 14, color: C.soft }}>Nothing found</Text> : null}
    </View>
  )
}
`),
  mk('ToggleRows', 'Settings switches', 'Rows with a label and a switch, for notification choices.', 4, 'Switch, Text, View', `export default function ToggleRows({ rows = [{ label: 'Order updates', on: true }, { label: 'Offers', on: false }, { label: 'Reminders', on: true }] }: { rows?: { label: string; on: boolean }[] }) {
  const [vals, setVals] = useState(rows.map(r => r.on))
  return (
    <View style={{ borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, marginVertical: 8 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
          <Text style={{ color: C.ink, fontWeight: '600' }}>{r.label}</Text>
          <Switch accessibilityLabel={r.label} value={vals[i]} onValueChange={v => setVals(a => a.map((x, k) => (k === i ? v : x)))} trackColor={{ true: C.accent, false: C.line }} />
        </View>
      ))}
    </View>
  )
}
`),
  mk('StarRating', 'Star rating', 'Five stars you tap to rate, with the number beside them.', 3, 'Pressable, Text, View', `export default function StarRating({ start = 0, onChange }: { start?: number; onChange?: (n: number) => void }) {
  const [n, setN] = useState(start)
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 8 }}>
      {[1, 2, 3, 4, 5].map(i => (
        <Pressable key={i} accessibilityRole="button" accessibilityLabel={i + ' stars'} hitSlop={6} onPress={() => { setN(i); onChange && onChange(i) }}>
          <Text style={{ fontSize: 32, color: i <= n ? C.accent : C.line }}>{'*'}</Text>
        </Pressable>
      ))}
      <Text style={{ marginLeft: 10, color: C.soft }}>{n ? n + ' of 5' : 'Tap to rate'}</Text>
    </View>
  )
}
`),
  mk('ConfirmSheet', 'Are you sure box', 'A box that slides up to confirm something that cannot be undone.', 6, 'Animated, Modal, Pressable, Text, View', `export default function ConfirmSheet({ label = 'Delete order', title = 'Delete this order?', text = 'This cannot be undone.', onConfirm }: { label?: string; title?: string; text?: string; onConfirm?: () => void }) {
  const [open, setOpen] = useState(false)
  const y = useRef(new Animated.Value(300)).current
  useEffect(() => { if (open) Animated.spring(y, { toValue: 0, useNativeDriver: true }).start() }, [open])
  const close = () => { Animated.timing(y, { toValue: 300, duration: 160, useNativeDriver: true }).start(() => setOpen(false)) }
  return (
    <View style={{ marginVertical: 8 }}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: C.card }}><Text style={{ color: C.ink, fontWeight: '700' }}>{label}</Text></Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={close}>
        <Pressable accessibilityLabel="Close" onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
          <Animated.View style={{ padding: 22, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: C.card, transform: [{ translateY: y }] }}>
            <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '800', color: C.ink }}>{title}</Text>
            <Text style={{ marginTop: 6, color: C.soft }}>{text}</Text>
            <Pressable accessibilityRole="button" onPress={() => { onConfirm && onConfirm(); close() }} style={{ marginTop: 18, borderRadius: 12, padding: 14, alignItems: 'center', backgroundColor: C.accent }}><Text style={{ color: '#fff', fontWeight: '700' }}>Yes, continue</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={close} style={{ marginTop: 8, padding: 14, alignItems: 'center' }}><Text style={{ color: C.soft, fontWeight: '700' }}>Cancel</Text></Pressable>
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  )
}
`),
  mk('OrderTimeline', 'Order progress', 'The steps of an order down the screen, with done steps filled.', 5, 'Text, View', `export default function OrderTimeline({ steps = ['Order placed', 'Packed', 'Out for delivery', 'Delivered'], current = 2 }: { steps?: string[]; current?: number }) {
  return (
    <View style={{ marginVertical: 8 }}>
      {steps.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row' }}>
          <View style={{ alignItems: 'center', width: 28 }}>
            <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: i <= current ? C.accent : C.line, backgroundColor: i < current ? C.accent : C.card }} />
            {i < steps.length - 1 ? <View style={{ width: 2, flex: 1, minHeight: 28, backgroundColor: i < current ? C.accent : C.line }} /> : null}
          </View>
          <Text style={{ marginLeft: 8, paddingBottom: 18, color: i <= current ? C.ink : C.soft, fontWeight: i === current ? '800' : '500' }}>{s}</Text>
        </View>
      ))}
    </View>
  )
}
`),
  mk('PriceCard', 'Price card', 'A plan with its price, a few lines and a button.', 5, 'Pressable, Text, View', `export default function PriceCard({ name = 'Monthly', price = '499', per = 'month', points = ['Unlimited bookings', 'Reminders on WhatsApp', 'Monthly report'], action = 'Choose', onPress }: { name?: string; price?: string; per?: string; points?: string[]; action?: string; onPress?: () => void }) {
  return (
    <View style={{ padding: 20, borderRadius: 20, backgroundColor: C.card, borderWidth: 2, borderColor: C.accent, marginVertical: 8 }}>
      <Text style={{ color: C.soft, fontWeight: '700' }}>{name}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 4 }}>
        <Text style={{ fontSize: 36, fontWeight: '800', color: C.ink }}>{price}</Text>
        <Text style={{ marginLeft: 6, marginBottom: 6, color: C.soft }}>per {per}</Text>
      </View>
      {points.map(p => <Text key={p} style={{ marginTop: 8, color: C.ink }}>{'- ' + p}</Text>)}
      <Pressable accessibilityRole="button" onPress={onPress} style={{ marginTop: 18, borderRadius: 12, padding: 14, alignItems: 'center', backgroundColor: C.accent }}><Text style={{ color: '#fff', fontWeight: '700' }}>{action}</Text></Pressable>
    </View>
  )
}
`),
  mk('ChatBubbles', 'Chat messages', 'Messages in two colours, yours on the right, with a box to type in.', 8, 'Pressable, ScrollView, Text, TextInput, View', `export default function ChatBubbles({ start = [{ me: false, text: 'Hello, is my bike ready?' }, { me: true, text: 'Yes, you can collect it after 5.' }] }: { start?: { me: boolean; text: string }[] }) {
  const [list, setList] = useState(start)
  const [t, setT] = useState('')
  const send = () => { if (!t.trim()) return; setList(l => l.concat([{ me: true, text: t.trim() }])); setT('') }
  return (
    <View style={{ marginVertical: 8 }}>
      <ScrollView style={{ maxHeight: 260 }}>
        {list.map((m, i) => (
          <View key={i} style={{ alignSelf: m.me ? 'flex-end' : 'flex-start', maxWidth: '80%', marginVertical: 4, padding: 12, borderRadius: 16, backgroundColor: m.me ? C.accent : C.card, borderWidth: m.me ? 0 : 1, borderColor: C.line }}>
            <Text style={{ color: m.me ? '#fff' : C.ink }}>{m.text}</Text>
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', marginTop: 8 }}>
        <TextInput value={t} onChangeText={setT} onSubmitEditing={send} placeholder="Type a message" placeholderTextColor={C.soft} accessibilityLabel="Message" style={{ flex: 1, height: 44, borderRadius: 14, paddingHorizontal: 14, color: C.ink, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }} />
        <Pressable accessibilityRole="button" onPress={send} style={{ marginLeft: 8, borderRadius: 14, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: C.accent }}><Text style={{ color: '#fff', fontWeight: '700' }}>Send</Text></Pressable>
      </View>
    </View>
  )
}
`),
  mk('BookingSlots', 'Pick a time', 'A grid of times to choose from, with the chosen one filled and a confirm button.', 7, 'Pressable, Text, View', `export default function BookingSlots({ slots = ['10:00', '11:30', '14:00', '16:30', '17:30', '18:00'], onConfirm }: { slots?: string[]; onConfirm?: (t: string) => void }) {
  const [t, setT] = useState('')
  const [done, setDone] = useState(false)
  if (done) return <View style={{ padding: 18, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, marginVertical: 8 }}><Text style={{ color: C.ink, fontWeight: '700' }}>{'Booked for ' + t}</Text></View>
  return (
    <View style={{ marginVertical: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {slots.map(s => (
          <Pressable key={s} accessibilityRole="button" accessibilityState={{ selected: t === s }} onPress={() => setT(s)} style={{ width: '31%', marginRight: '2%', marginBottom: 8, paddingVertical: 12, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: t === s ? C.accent : C.line, backgroundColor: t === s ? C.accent : C.card }}>
            <Text style={{ fontWeight: '700', color: t === s ? '#fff' : C.ink }}>{s}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" disabled={!t} onPress={() => { setDone(true); onConfirm && onConfirm(t) }} style={{ marginTop: 4, borderRadius: 12, padding: 14, alignItems: 'center', backgroundColor: C.accent, opacity: t ? 1 : 0.4 }}><Text style={{ color: '#fff', fontWeight: '700' }}>{t ? 'Confirm ' + t : 'Pick a time'}</Text></Pressable>
    </View>
  )
}
`),
]
