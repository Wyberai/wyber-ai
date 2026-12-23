// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/groves', 'POST', { name: 'Alder Bottom', place: 'Wet meadow below Fennel Farm', lat: 53.9621, lon: -1.0815, species: 'Alder, willow, black poplar', capacity: 600, price: 500, about: 'To slow the water before it reaches the village.' })
    await api('/groves', 'POST', { name: 'School Wood', place: 'Behind Hollins Primary', lat: 53.9702, lon: -1.0651, species: 'Oak, rowan, hazel', capacity: 250, price: 800, about: 'The children will grow up with it.' })
    const d = await api('/public/groves')
    for (const [i, [name, trees, dedication]] of [['Hana Ito', 120, 'For Grandad'], ['Moss & Co', 300, ''], ['Leo Ward', 25, 'Born in April']].entries()) await api('/public/give', 'POST', { grove: d.groves[i % 2].id, trees: i === 1 ? 100 : trees, name, email: `t${i}@example.test`, dedication, listed: true })
    const o = await api('/office')
    for (const g of o.gifts) await api(`/gifts/${g.id}/received`, 'POST', {})
    await api(`/groves/${d.groves[0].id}/plant`, 'POST', { date: o.today, trees: 90, volunteers: 14, note: 'First day' })
  },
  screens: [['Groves', '/?groves', 'Alder Bottom'], ['Gifts', '/', 'Hana Ito']],
}
