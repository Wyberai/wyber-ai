// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, item, colour] of [[0, 'Harriet Cole', 'Satchel', 'Chestnut'], [1, 'Ben Adeyemi', 'Belt', 'Tan']]) await api('/public/orders', 'POST', { name, item, colour, initials: i ? 'BA' : '', address: '1 Mill Lane', email: `k${i}@example.test` })
    const o = (await api('/bench')).orders[0]
    await api(`/orders/${o.id}`, 'POST', { what: 'paid' })
  },
  screens: [['Site', '/', 'improve with scuffs'], ['Queue', '/?admin', 'Harriet Cole'], ['Hides', 'Hides', 'not promised']],
}
