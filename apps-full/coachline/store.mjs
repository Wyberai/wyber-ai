// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/vehicles', 'POST', { reg: 'KC 53 ABC', seats: 53, rate: 30000, hour: 4500 })
    await api('/vehicles', 'POST', { reg: 'KC 16 MIN', seats: 16, rate: 15000, hour: 3000 })
    await api('/drivers', 'POST', { name: 'Marta Quinn' })
    const d = await api('/diary')
    const ids = []
    for (const [customer, destination, passengers] of [['Hillview School', 'Science museum', 48], ['Rotary Club', 'Coast and gardens', 40], ['Wedding party', 'Barn venue', 30]]) ids.push((await api('/charters', 'POST', { customer, email: 'x@example.test', origin: 'Town hall', destination, date: d.today, start: ids.length === 2 ? '18:30' : ids.length ? '12:00' : '08:00', finish: ids.length === 2 ? '23:00' : ids.length ? '17:00' : '11:00', passengers, km: 120, vehicle: d.vehicles[0].id })).id)
    const after = await api('/diary')
    const token = after.charters.find((c) => c.id === ids[0]).token
    await api(`/public/quote/${token}`, 'POST', {})
    const c = (await api('/diary')).charters.find((x) => x.id === ids[0])
    await api(`/charters/${c.id}/pay`, 'POST', { amount: c.deposit })
    await api(`/charters/${c.id}/driver`, 'POST', { driver: d.drivers[0].id })
  },
  screens: [['Charters', '/', 'Hillview School'], ['Fleet', 'Fleet', 'Marta Quinn']],
}
