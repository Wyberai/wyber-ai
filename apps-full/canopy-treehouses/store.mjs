// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    const { today } = await api('/lodge')
    const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 7 + (7 - x.getUTCDay()) % 7)
    const add = (n) => { const d = new Date(x); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
    for (const [i, name] of ['Freya Dunn', 'Luis Ortega'].entries()) {
      const q = { arrive: add(i * 3), leave: add(i * 3 + 2), guests: 2 }
      const list = await api('/public/free?' + new URLSearchParams(q))
      await api('/public/stays', 'POST', { ...q, tree: list[i].id, name, phone: '07000 000000', email: `t${i}@example.test` })
    }
  },
  screens: [['Site', '/', 'where the owls are'], ['Stays', '/?admin', 'Freya Dunn'], ['Round', 'Round', 'Beech Loft']],
}
