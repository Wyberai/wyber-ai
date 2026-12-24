// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = new Date().toLocaleDateString('en-CA')
    const b = await api('/bookings', 'POST', { vehicleId: 'v1', first: d, last: d, purpose: 'North round' })
    await api(`/bookings/${b.id}/out`, 'POST', { km: 48200 })
    for (const [vehicleId, kind, amount, km, litres] of [['v2', 'fuel', 9800, 112400, 68], ['v2', 'fuel', 10400, 112990, 71], ['v3', 'repair', 23000], ['v4', 'tyres', 41000], ['v1', 'insurance', 62000]]) await api('/costs', 'POST', { vehicleId, kind, amount, km, litres })
    await api('/defects', 'POST', { vehicleId: 'v4', what: 'Brake warning light on', unsafe: true })
  },
  screens: [['Fleet', '/', 'RW24 VAN'], ['Bookings', 'Bookings', 'North round'], ['Costs', 'Costs', 'By type']],
}
