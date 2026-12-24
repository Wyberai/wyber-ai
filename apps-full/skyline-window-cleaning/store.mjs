// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, address] of [[0, 'P. Ashworth', '5 Cedar Walk'], [1, 'M. Ferreira', '9 Cedar Walk']]) await api('/public/customers', 'POST', { name, address, postcode: 'LS6 2AB', property: 'Semi detached', weeks: 4, look: 'Eight windows and a porch.', phone: '07000 000000', email: `w${i}@example.test` })
    for (const c of (await api('/van')).customers) await api(`/customers/${c.id}`, 'POST', { what: 'price', price: 1800 })
  },
  screens: [['Site', '/', 'stop noticing'], ['Today', '/?admin', 'Rain day'], ['Customers', 'Customers', 'P. Ashworth']],
}
