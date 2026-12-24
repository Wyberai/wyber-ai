// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { sameDayUntil: '23' })
    const s = await api('/public/shop')
    for (const [i, [recipient, card]] of [['June Okafor', 'Happy birthday'], ['Lee Park', 'Thinking of you'], ['Ravi Shah', '']].entries()) await api('/public/order', 'POST', { bouquet: s.bouquets[i].id, date: s.days[0].date, window: s.days[0].windows[i % 2], recipient, address: `${i + 4} Mill Lane`, card, buyer: 'A. Buyer', email: 'x@example.test' })
    const d = await api('/desk')
    await api('/orders/' + d.orders[0].id, 'POST', { action: 'next' })
  },
  screens: [['Shop', '/?shop', 'Blush'], ['Deliveries', '/', 'Mill Lane']],
}
