// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, kind, service] of [[0, 'Harold Penn', 'Mantel', 'Service and oil'], [1, 'Yusuf Demir', 'Wall', 'Pendulum repair']]) await api('/public/clocks', 'POST', { name, kind, service, story: 'Belonged to my grandmother; stops after an hour.', phone: '07000 000000', email: `l${i}@example.test` })
    const c = (await api('/bench')).clocks[0]
    await api(`/clocks/${c.id}`, 'POST', { what: 'receive', condition: 'Small chip on the left foot' })
    await api(`/clocks/${c.id}`, 'POST', { what: 'estimate', work: 'Strip, clean and oil', amount: 14500 })
  },
  screens: [['Site', '/', 'keeping time'], ['Clocks', '/?admin', 'Harold Penn']],
}
