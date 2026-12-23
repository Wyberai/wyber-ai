// Sample activity and screens for the store pictures. Pupils are made up.
export default {
  async demo(api) {
    for (const [i, name] of [[0, 'Frankie D.'], [1, 'Sol Ammar'], [4, 'June Park']]) {
      const s = await api('/public/school')
      const slot = s.courses[i].slots[i]
      await api('/public/pupils', 'POST', { course: s.courses[i].id, weekday: slot.weekday, time: slot.time, name, contact: '07000 000000', email: `p${i}@example.test` })
    }
    await api('/settings', 'PATCH', { showdate: new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10) })
  },
  screens: [['Site', '/', 'end with a gig'], ['Register', '/?admin', 'Frankie D.'], ['Show', 'Show', 'Termly show']],
}
