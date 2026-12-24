// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/desk')
    const later = (n) => new Date(Date.parse(today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const name of ['Nia Cole', 'Omar Haddad', 'Petra Lind', 'Quin Ashe']) await api('/team', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    for (const [name, vendor, seats, cost, days] of [['Design suite', 'Pixel Co', 6, 360000, 120], ['Video editor', 'Frameworks', 3, 90000, 20], ['Password manager', 'Keyring', 12, 72000, 200]]) await api('/licences', 'POST', { name, vendor, seats, cost, renews: later(days), notice: 30 })
    const d = await api('/desk')
    for (const [i, l] of d.licences.entries()) for (const p of d.people.slice(0, 4 - i)) await api(`/licences/${l.id}/assign`, 'POST', { person: p.id }).catch(() => {})
    await api('/assets', 'POST', { tag: 'LT-01', kind: 'Laptop 14 inch' })
    await api('/assets/LT-01', 'POST', { action: 'give', person: d.people[0].id })
    await api('/assets', 'POST', { tag: 'MN-02', kind: '27 inch monitor' })
  },
  screens: [['Licences', '/', 'Design suite'], ['Equipment', 'Equipment', 'LT-01']],
}
