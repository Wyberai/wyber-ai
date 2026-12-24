// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    const s = await api('/public/salon')
    const d = await api('/book')
    const add = (n) => { const x = new Date(d.today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    await api('/patch', 'POST', { name: 'F. Haldane', email: 'f@example.test' })
    for (const [i, name, svc, who] of [[0, 'F. Haldane', 1, 1], [1, 'K. Osei', 0, 2], [2, 'W. Lange', 3, 1]]) {
      let n = 3, times = []
      while (!times.length) { times = await api(`/public/slots?service=${s.services[svc].id}&stylist=${s.stylists[who].id}&date=${add(n)}`); if (!times.length) n++ }
      await api('/public/bookings', 'POST', { service: s.services[svc].id, stylist: s.stylists[who].id, date: add(n), time: times[0], name, email: i ? `v${i}@example.test` : 'f@example.test' })
    }
  },
  screens: [['Site', '/', 'in three weeks'], ['Clients', '/?admin', 'Appointment book'], ['Patch tests', 'Clients', 'F. Haldane']],
}
