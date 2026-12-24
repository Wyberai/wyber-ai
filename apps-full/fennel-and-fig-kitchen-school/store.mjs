// Sample activity and screens for the store pictures. Cooks are made up.
export default {
  async demo(api) {
    const { today } = await api('/kitchen')
    const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 9)
    await api('/sessions', 'POST', { lesson: 'Fresh pasta night', date: x.toISOString().slice(0, 10), time: '18:30' })
    const s = await api('/public/school')
    for (const [i, name, cooks] of [[0, 'Greta Olsen', 2], [1, 'Sol Ramirez', 1]]) await api('/public/seats', 'POST', { session: s.sessions[0].id, name, cooks, allergies: i ? 'sesame' : '', email: `k${i}@example.test` })
  },
  screens: [['Site', '/', 'keep it for life'], ['Classes', '/?admin', 'Fresh pasta night'], ['Shopping', 'Shopping', '600 g 00 flour']],
}
