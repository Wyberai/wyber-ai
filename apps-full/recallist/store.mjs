// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/worklist')
    const ago = (days) => new Date(Date.parse(today + 'T12:00:00Z') - days * 864e5).toISOString().slice(0, 10)
    for (const [name, service, days] of [['Grace Adu', 'checkup', 200], ['Leo Varga', 'hygiene', 95], ['Nia Coleman', 'eyes', 740], ['Omar Haddad', 'checkup', 178], ['Ruth Stein', 'hygiene', 110]]) await api('/people-list', 'POST', { name, phone: '555 0100', service, lastVisit: ago(days) })
    const w = await api('/worklist')
    await api(`/recalls/${w.list[0].id}/attempt`, 'POST', { how: 'call', outcome: 'no answer' })
    await api(`/recalls/${w.list[1].id}/book`, 'POST', { date: today })
  },
  screens: [['Call list', '/', 'Grace Adu'], ['People', 'People', 'Leo Varga']],
}
