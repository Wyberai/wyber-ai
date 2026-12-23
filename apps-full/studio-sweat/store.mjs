// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { trial: '4' })
    const members = []
    for (const name of ['Dee', 'Eli', 'Fen', 'Gia', 'Hal', 'Ivy']) members.push(await api('/public/join', 'POST', { name, email: name + '@example.test' }))
    const w = await api('/public/week')
    for (const [i, m] of members.entries()) for (const c of [w.classes[0], w.classes[1 + (i % 3)], w.classes[4]]) if (c) await api('/public/me/' + m.token, 'POST', { class: c.id }).catch(() => {})
  },
  screens: [['Timetable', '/?timetable', 'Sunrise flow'], ['This week', '/', 'Sunrise flow']],
}
