// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/rounds')
    await api('/rounds', 'POST', { name: 'North side', weekday: new Date(today + 'T12:00:00Z').getUTCDay() })
    const { rounds } = await api('/rounds')
    for (const [name, address, waste] of [['Corner Cafe', '2 High St', 'Food'], ['Bright Dental', '14 High St', 'General'], ['Mill Offices', 'Mill Lane', 'Cardboard'], ['The Fox', 'Green Road', 'Glass'], ['Park School', 'Park Road', 'General']]) await api('/sites', 'POST', { name, address, email: 'x@example.test', round: rounds[0].id, start: today, bins: 2, waste, weeks: 1 })
    const stops = await api(`/sheet?round=${rounds[0].id}`)
    await api('/pickups/' + stops[0].id, 'POST', { stage: 'collected', kg: 84 })
    await api('/pickups/' + stops[1].id, 'POST', { stage: 'missed', reason: 'No access' })
    await api('/pickups/' + stops[2].id, 'POST', { stage: 'en route' })
  },
  screens: [['Rounds', '/', 'Corner Cafe'], ['Customers', 'Customers', 'Park School'], ['Report', 'Report', 'No access']],
}
