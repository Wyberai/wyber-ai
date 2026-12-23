// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const m = await api('/public/sessions')
    const date = new Date(Date.parse(m.today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
    const d = await api('/public/sessions?date=' + date)
    for (const [i, name] of ['Freya Lind', 'Sunil Rao', 'The Mbeki family'].entries()) { const { token } = await api('/public/register', 'POST', { name, email: `s${i}@example.test` }); await api('/public/me/' + token, 'POST', { action: 'book', session: d.sessions[i === 2 ? 1 : 0].id, date, adults: i === 2 ? 2 : 1, children: i === 2 ? 3 : 0 }) }
  },
  screens: [['Swim', '/?swim', 'Swim lanes and family splash'], ['Poolside', '/', 'Poolside'], ['Timetable', 'Timetable', 'Freya Lind']],
}
