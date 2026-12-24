// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, name, address, job] of [[0, 'Fay Okoro', '12 Hill Rise, AB1 3EF', 'Roof inspection'], [1, 'Marcus Lund', 'Dock Road site, AB2 4GH', 'Site progress']]) await api('/public/flights', 'POST', { name, address, job, look: 'Ridge tiles after the storm.', phone: '07000 000000', email: `d${i}@example.test` })
    const d = await api('/hangar')
    const f = d.flights[0]
    await api(`/flights/${f.id}`, 'POST', { what: 'airspace', airspace: 'Open airspace' })
    await api(`/flights/${f.id}`, 'POST', { what: 'schedule', date: d.today })
  },
  screens: [['Site', '/', 'without scaffolding'], ['Flights', '/?admin', 'Hill Rise']],
}
