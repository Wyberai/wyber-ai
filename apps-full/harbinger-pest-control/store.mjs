// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, address, pest, business] of [[0, 'Meera Shah', '5 Granary Mews', 'Mice', false], [1, 'The Copper Kettle', '18 Market Row', 'Rats', true]]) await api('/public/cases', 'POST', { name, address, pest, business, signs: 'Droppings by the back door.', phone: '07000 000000', email: `h${i}@example.test` })
    const c = (await api('/desk')).cases.find((x) => x.name === 'Meera Shah')
    await api(`/cases/${c.id}`, 'POST', { what: 'inspect', price: 9500, gaps: 'Pipe under sink - Wire wool and mortar' })
  },
  screens: [['Site', '/', 'gap sealed'], ['Cases', '/?admin', 'Granary Mews']],
}
