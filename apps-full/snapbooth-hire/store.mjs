// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/booths')
    const t = Date.parse(d.today + 'T12:00:00Z')
    const date = (n) => new Date(t + n * 864e5).toISOString().slice(0, 10)
    for (const [i, [name, venue]] of [['Priya and Dan', 'The Old Granary'], ['Hartley School', 'Sports hall'], ['Moss & Co', 'Canal Wharf loft']].entries()) await api('/public/enquire', 'POST', { booth: d.booths[i].id, date: date(20 + i * 8), miles: 15 + i * 20, name, email: `p${i}@example.test`, phone: '555 10' + i, venue, access: i ? '' : 'Two steps at the side door', extras: i === 0 ? [d.extras[0].id] : [] })
    const o = await api('/office')
    await api(`/bookings/${o.bookings[0].id}/money`, 'POST', { amount: o.bookings[0].deposit })
  },
  screens: [['Booths', '/?booths', 'Booths that make the party'], ['Jobs', '/', 'Priya and Dan']],
}
