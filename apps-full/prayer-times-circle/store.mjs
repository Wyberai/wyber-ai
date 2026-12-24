// Sample activity and screens for the store pictures.
const screens = [['Week', '/', 'Evening prayer'], ['Times', 'Times🕰', 'Add a weekly gathering'], ['Member', '/', 'Evening prayer']]
export default {
  async demo(api) {
    const tomorrow = (new Date().getDay() + 1) % 7
    await api('/gatherings', 'POST', { name: 'Evening prayer', weekday: tomorrow, time: '19:15', place: 'Side chapel' })
    await api('/gatherings', 'POST', { name: 'Morning reflection', weekday: (tomorrow + 2) % 7, time: '07:30', place: 'Library room', note: 'Tea afterwards' })
    const tokens = []
    for (const name of ['Ruth', 'Daniel', 'Amara']) tokens.push((await api('/public/join', 'POST', { name })).token)
    const d = await api('/circle')
    for (const t of tokens.slice(1)) await api(`/public/member/${t}`, 'POST', { gathering: d.upcoming[0].id, date: d.upcoming[0].date, guests: 1 })
    await api('/notices', 'POST', { body: 'The side door is open from seven.' })
    screens[2][1] = `/?m=${tokens[0]}`
  },
  screens,
}
