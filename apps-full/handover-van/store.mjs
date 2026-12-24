// Sample activity and screens for the store pictures. Registrations are made up.
export default {
  async demo(api) {
    await api('/vans', 'POST', { reg: 'VN27 DMO', name: 'North round' })
    await api('/vans', 'POST', { reg: 'VN27 TST', name: 'Depot spare' })
    const d = await api('/yard')
    const answers = Object.fromEntries(d.checks.map((c) => [c, c !== 'Mirrors and glass']))
    await api('/walks', 'POST', { van: d.vans[0].id, miles: 41230, fuel: 6, answers, defects: [{ check: 'Mirrors and glass', area: 'driver side', what: 'Mirror casing cracked' }] })
  },
  screens: [['Yard', '/', 'VN27 DMO'], ['Log', 'Log📋', 'Walkarounds'], ['Fleet', 'Fleet🔧', 'Add a vehicle']],
}
