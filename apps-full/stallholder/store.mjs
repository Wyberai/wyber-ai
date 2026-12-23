// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = new Date(Date.now() + 400 * 864e5).toLocaleDateString('en-CA')
    for (const [name, category, sells, power] of [['Crumb & Co', 'food', 'Sourdough and buns', false], ['Little Roast', 'drink', 'Coffee', true], ['Fern Studio', 'craft', 'Prints', false], ['Hill Farm', 'produce', 'Vegetables', false], ['Second Spin', 'vintage', 'Records', false], ['Bao House', 'food', 'Steamed buns', true]]) await api('/public/apply', 'POST', { name, category, sells, power, email: name.toLowerCase().replace(/[^a-z]/g, '') + '@example.test', insuredTo: later })
    const traders = await api('/traders')
    for (const t of traders) { await api(`/traders/${t.id}/approve`, 'POST', {}); await api('/markets/m1/request', 'POST', { traderId: t.id }) }
    const { requests } = await api('/markets/m1')
    const spots = { 'Crumb & Co': 'p13', 'Little Roast': 'p11', 'Fern Studio': 'p22', 'Hill Farm': 'p15', 'Bao House': 'p21' }
    for (const r of requests) if (spots[r.name]) await api(`/bookings/${r.id}/allocate`, 'POST', { pitchId: spots[r.name] })
  },
  screens: [['Pitch map', '/', 'Crumb & Co'], ['Traders', 'Traders', 'Hill Farm'], ['Takings', 'Takings', 'Fees received']],
}
