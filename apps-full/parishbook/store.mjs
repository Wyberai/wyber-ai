// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/week')
    const day = (n) => new Date(Date.parse(today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    await api('/services', 'POST', { roomId: 'church', title: 'Morning service', date: day(3), start: '10:00', end: '11:15', leader: 'Rev. Okafor', weeks: 4 })
    await api('/services', 'POST', { roomId: 'church', title: 'Evening prayer', date: day(1), start: '18:00', end: '18:45', weeks: 4 })
    for (const [roomId, title, n, start, end, contact] of [['hall', 'Toddler group', 1, '09:30', '11:30', 'Jess Moyo'], ['hall', 'Birthday party', 2, '14:00', '17:00', 'R. Silva'], ['room', 'Residents meeting', 4, '19:00', '20:30', 'T. Haines']]) await api('/hires', 'POST', { roomId, title, date: day(n), start, end, contact, email: 'hirer@example.test' })
    const rows = await api('/hires')
    await api('/hires/' + rows.find((r) => r.title === 'Toddler group').id, 'POST', { action: 'approve', fee: 0 })
    const party = rows.find((r) => r.title === 'Birthday party')
    await api('/hires/' + party.id, 'POST', { action: 'approve' })
  },
  screens: [['Week', '/', 'Evening prayer'], ['Hires', 'Hires', 'Birthday party'], ['What’s on', '/?whatson', 'Morning service']],
}
