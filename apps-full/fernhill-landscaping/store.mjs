// Sample activity and screens for the store pictures. Addresses are made up.
export default {
  async demo(api) {
    for (const [i, name, address, want] of [[0, 'M. Treharne', '6 Sluice Lane', 'Somewhere to sit after work that does not need mowing.'], [1, 'K. Adeyemi', '22 Barley Close', 'A dry path to the shed and something for bees.']]) {
      const f = await api('/public/firm')
      await api('/public/gardens', 'POST', { visit: f.visits[i], name, address, want, hours: 1, phone: '07000 000000', email: `g${i}@example.test` })
    }
    const d = await api('/yard')
    const g = d.gardens[0].id
    await api(`/gardens/${g}`, 'POST', { what: 'survey', soil: 'Clay', shade: 'Part shade', size: 48 })
    await api(`/gardens/${g}`, 'POST', { what: 'plant', name: 'Hydrangea', count: 3 })
    await api(`/gardens/${g}`, 'POST', { what: 'design', design: 'Gravel seat in the last of the sun, clay-loving planting around it.', stages: 'Clearance 450\nPaths and seat 2400\nPlanting 700' })
  },
  screens: [['Site', '/', 'survive a real week'], ['Designing', '/?admin', 'Sluice Lane'], ['Building', 'Building', 'No jobs on site']],
}
