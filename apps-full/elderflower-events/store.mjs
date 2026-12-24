// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    const { earliest } = await api('/public/firm')
    const add = (n) => { const x = new Date(earliest + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    for (const [i, name, occasion] of [[0, 'Grace Lindqvist', 'Garden party'], [1, 'Arun Mehta', 'Product launch']]) {
      const { token } = await api('/public/events', 'POST', { name, occasion, date: add(30 + i * 9), guests: 60, budget: 450000, venue: 'Orchard House', wishes: '', phone: '07000 000000', email: `v${i}@example.test` })
      if (!i) {
        const e = (await api('/office')).events[0]
        for (const [label, cost, supplier] of [['Marquee and chairs', 145000, 'Hill Hire'], ['Supper', 180000, 'Local kitchen'], ['Toilets', 38000, 'Comfort Co']]) await api(`/events/${e.id}`, 'POST', { what: 'line', label, cost, supplier })
        await api(`/events/${e.id}`, 'POST', { what: 'send' })
        await api('/public/party/' + token, 'POST', { what: 'agree' })
      }
    }
  },
  screens: [['Site', '/', 'run themselves'], ['Events', '/?admin', 'Grace Lindqvist'], ['To do', 'To do', 'Confirm suppliers']],
}
