// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [reg, name, bay, power, hour] of [['KT26 ELM', 'Nissan Leaf', 'Station car park', 'electric', 600], ['KT25 OAK', 'Ford Fiesta', 'Library bay', 'petrol', 500], ['KT24 ASH', 'Kia Niro', 'Mill Lane', 'hybrid', 700], ['KT23 YEW', 'Ford Transit', 'Depot', 'diesel', 1100]]) await api('/cars', 'POST', { reg, name, bay, power, hour, per_mile: 25, odometer: 12000 })
    const people = []
    for (const [i, name] of ['Lena Frost', 'Musa Bello', 'Nia Grant'].entries()) people.push(await api('/public/join', 'POST', { name, email: `m${i}@example.test`, licence: 'DL' + (1000 + i), licence_until: '2035-01-01' }))
    const f = await api('/fleet')
    for (const m of f.members.slice(0, 2)) await api(`/members/${m.id}/state`, 'POST', { state: 'approved' })
    const d = new Date(Date.parse(f.now.slice(0, 10) + 'T12:00:00Z') + 2 * 864e5).toISOString().slice(0, 10)
    for (const [p, c, h] of [[0, 0, '09'], [1, 1, '10'], [0, 2, '14']]) await api('/public/me/' + people[p].token, 'POST', { action: 'book', car: f.cars[c].id, starts: `${d}T${h}:00`, hours: 3 }).catch(() => {})
  },
  screens: [['Cars', '/?cars', 'Nissan Leaf'], ['Fleet', '/', 'Trips']],
}
