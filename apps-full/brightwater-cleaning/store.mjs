// Sample activity and screens for the store pictures. Homes are made up.
export default {
  async demo(api) {
    await api('/cleaners', 'POST', { name: 'Dana M.', days: [1, 2, 3, 4, 5], hours: 8 })
    const f = await api('/public/firm')
    for (const [name, address, s] of [['Oren', 'Flat 2, 9 Mill Lane', 0], ['Priya', '41 Orchard Way', 1], ['Sam', '3 Quay Steps', 2]]) await api('/public/homes', 'POST', { service: f.services[s].id, rooms: 2, baths: 1, weekday: 2, name, email: `${name}@example.test`, address })
    const d = await api('/rota')
    const next = new Date(Date.now() + 86400000)
    while ([0, 6].includes(next.getDay())) next.setDate(next.getDate() + 1)
    await api(`/homes/${d.homes[0].id}/assign`, 'POST', { cleaner: d.cleaners[0].id, start: next.toISOString().slice(0, 10) })
  },
  screens: [['Site', '/', 'forgot you had'], ['Week', '/?admin', 'Mill Lane'], ['Homes', 'Homes', 'Quay Steps']],
}
