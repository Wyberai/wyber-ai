// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, address, work] of [[0, 'Ruth Calder', 'High Barn, AB1 5JK', 'Dry stone wall'], [1, 'Amir Haddad', '3 Kiln Lane', 'Lime repointing']]) await api('/public/enquiries', 'POST', { name, address, work, about: 'The old wall has slumped along the lane.', phone: '07000 000000', email: `f${i}@example.test` })
    const d = await api('/yard')
    await api(`/projects/${d.projects[0].id}`, 'POST', { what: 'visit', date: d.today })
    await api(`/projects/${d.projects[0].id}`, 'POST', { what: 'price', length: 14, height: 1.2, stone: 'Local gritstone', price: 420000 })
  },
  screens: [['Site', '/', 'always there'], ['Jobs', '/?admin', 'High Barn']],
}
