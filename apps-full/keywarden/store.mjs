// Sample activity and screens for the store pictures.
const screens = [['Diary', '/', '14 Orchard Lane'], ['Visitor', '/', 'Your viewing'], ['Again', '/', '14 Orchard Lane']]
export default {
  async demo(api) {
    await api('/homes', 'POST', { address: '14 Orchard Lane', hook: 'A3' })
    await api('/homes', 'POST', { address: 'Flat 2, Mill Court', hook: 'B1' })
    const d = await api('/desk')
    const later = new Date(Date.parse(d.today) + 864e5).toISOString().slice(0, 10)
    const { token } = await api('/viewings', 'POST', { home: d.homes[0].id, date: later, time: '10:00', visitor: 'Ana Petrova', contact: 'ana@example.test' })
    await api('/viewings', 'POST', { home: d.homes[1].id, date: d.today, time: '23:00', visitor: 'Joe Lim', contact: 'joe@example.test' })
    await api(`/viewings/${(await api('/desk')).viewings[0].id}/out`, 'POST', {})
    screens[1][1] = `/?viewing=${token}`
  },
  screens,
}
