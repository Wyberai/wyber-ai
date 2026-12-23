// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/site')
    const at = (n) => new Date(Date.parse(d.today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const [i, name] of ['Robin Hale', 'Suki Mori', 'Ade Balogun'].entries()) await api('/public/book', 'POST', { pitch: d.pitches[i].id, arrive: at(2 + i), leave: at(5 + i), people: 2, wood: 2, name, email: `c${i}@example.test`, phone: '555 05' + i })
    const s = await api('/site')
    await api(`/stays/${s.stays[0].id}/state`, 'POST', { to: 'booked' })
  },
  screens: [['Site', '/?site', 'Stream Side'], ['Arrivals', '/', 'Robin Hale']],
}
