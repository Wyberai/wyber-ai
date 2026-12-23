// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/members', 'POST', { name: 'Elin Moor', email: 'm@example.test', until: '2030-01-01' })
    const m = await api('/public/visit')
    let d = m
    for (let i = 1; i < 8 && !d.slots.length; i++) d = await api('/public/visit?date=' + new Date(Date.parse(m.today + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10))
    const adult = d.tickets.find((t) => t.name === 'Adult').id, child = d.tickets.find((t) => t.name === 'Child').id
    for (const [i, name] of ['Hana Ito', 'Marc Dubois', 'Zuri Cole'].entries()) await api('/public/book', 'POST', { date: d.date, hour: d.slots[i % d.slots.length].hour, name, email: `v${i}@example.test`, tickets: { [adult]: 2, [child]: i }, access: i === 2 ? 'wheelchair' : '' })
    await api('/door', 'POST', { change: 40 })
  },
  screens: [['Visit', '/?visit-us', 'Timed entry and late nights'], ['Door', '/', 'In the building'], ['Entry times', 'Entry times', 'Elin Moor']],
}
