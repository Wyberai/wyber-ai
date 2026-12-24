// Sample activity and screens for the store pictures. A job is added for the
// current month so the first screen is never empty.
export default {
  async demo(api) {
    const month = new Date().getMonth() + 1
    await api('/beds', 'POST', { name: 'Tomato bed', days: 2 })
    await api('/beds', 'POST', { name: 'Front pots', days: 3 })
    await api('/jobs', 'POST', { title: 'Check the water butt', months: [month] })
    await api('/jobs', 'POST', { title: 'Tidy the shed', months: [month, (month % 12) + 1] })
    const d = await api('/garden')
    await api(`/beds/${d.beds[0].id}/water`, 'POST', {})
  },
  screens: [['Jobs', '/', 'to do'], ['Water', 'Water💧', 'Tomato bed'], ['Year', 'Year📅', 'A yearly job']],
}
