// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const t = await api('/box')
    const at = (n) => new Date(Date.parse(t.today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const [title, act, n, capacity, price] of [['Songs for the Harvest', 'The Threshers', 6, 80, 1400], ['Loud Tuesday', 'Kite Engine', 12, 40, 900], ['An Evening of Strings', 'Vale Quartet', 20, 120, 1800]]) await api('/gigs', 'POST', { title, act, date: at(n), doors: '19:30', capacity, price, fee: 100, costs: 15000, split: 70 })
    const d = await api('/box')
    for (const [i, name] of ['Jess', 'Kofi', 'Lior', 'Mina', 'Nils'].entries()) await api('/public/buy', 'POST', { gig: d.gigs[i % 3].id, qty: 2 + (i % 3), name, email: `g${i}@example.test` })
  },
  screens: [['Gigs', '/?gigs', 'Loud Tuesday'], ['Box office', '/', 'Songs for the Harvest']],
}
