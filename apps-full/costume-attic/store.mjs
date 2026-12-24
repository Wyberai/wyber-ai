// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, era, size, fee, deposit, about, pieces] of [['Roaring Twenties', '1920s', 'M', 2800, 6000, 'Fringe that moves when you do.', ['Dress', 'Headband', 'Gloves', 'Pearls']], ['Ringmaster', 'Circus', 'L', 3200, 7000, 'The one everyone looks at.', ['Tailcoat', 'Top hat', 'Cane']], ['Space Cadet', 'Retro sci-fi', 'S', 2400, 5000, 'Silver, unapologetically.', ['Suit', 'Helmet', 'Boots']]]) { await api('/looks', 'POST', { name, era, size, fee, deposit, about }); const d = await api('/rail'); const l = d.looks.find((x) => x.name === name); for (const p of pieces) await api(`/looks/${l.id}/pieces`, 'POST', { name: p, replace_cost: 1500 }) }
    const d = await api('/public/looks')
    const at = (n) => new Date(Date.parse(d.today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const [i, name] of ['Priya Nand', 'Jonah Weir'].entries()) await api('/public/book', 'POST', { look: d.looks[i].id, collect: at(3 + i), back: at(5 + i), name, email: `c${i}@example.test`, measures: '170, 92, 76' })
  },
  screens: [['Rail', '/?looks', 'Ringmaster'], ['Desk', '/', 'Priya Nand']],
}
