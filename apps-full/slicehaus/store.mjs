// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const m = await api('/public/menu')
    const d = new Date(Date.parse(m.nights[0].date + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
    const n = await api('/public/menu?date=' + d)
    for (const [i, name] of ['Gus', 'Lila', 'Omar', 'Wren'].entries()) await api('/public/order', 'POST', { date: d, slot: n.slots[i % 3].slot, name, email: `s${i}@example.test`, pies: { [n.pies[i % 4].id]: 1 + (i % 2) } })
  },
  screens: [['Menu', '/?menu', 'Pepperoni honey'], ['Dough', '/', 'Oven']],
}
