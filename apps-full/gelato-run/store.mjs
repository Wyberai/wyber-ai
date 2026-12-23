// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const k = await api('/kitchen')
    for (const [i, f] of k.flavours.filter((f) => !f.season).entries()) await api('/batches', 'POST', { flavour: f.id, tubs: [20, 14, 4, 16][i % 4] })
    const m = await api('/public/menu')
    const r = m.runs[0]
    for (const [i, name] of ['Olive Park', 'Pat Singh', 'Ruby Tan'].entries()) await api('/public/order', 'POST', { date: r.date, hour: r.hour, area: m.areas[i % 2].id, address: `${3 + i} Orchard Way`, name, email: `g${i}@example.test`, phone: '555 02' + i, tubs: { [m.flavours[i].id]: 2 } }).catch(() => {})
  },
  screens: [['Menu', '/?menu', 'Pistachio'], ['Van', '/', 'Orchard Way']],
}
