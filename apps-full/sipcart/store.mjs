// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    let d = await api('/roastery')
    const by = (n) => d.coffees.find((c) => c.name === n).id
    for (const [n, green, out] of [['Morning Fold', 6000, 5050], ['Low Lamp', 5000, 4150]]) await api('/roasts', 'POST', { coffee: by(n), green, out })
    for (const [name, coffee, bags] of [['Ola Brandt', 'Morning Fold', 2], ['Pim de Vries', 'Kite Hill', 3], ['Rui Alves', 'Low Lamp', 1], ['Sia Holm', 'Still Water', 2]]) await api('/public/order', 'POST', { name, coffee: by(coffee), bags, email: 'x@example.test', address: '3 Wharf St' })
    await api('/public/repeat', 'POST', { name: 'Tove Lind', coffee: by('Morning Fold'), bags: 1, weeks: 2, email: 't@example.test', address: '9 Hill Rd' })
    d = await api('/roastery')
    await api(`/orders/${d.orders.find((o) => o.name === 'Ola Brandt').id}/send`, 'POST', {})
  },
  screens: [['Shop', '/?shop', 'Kite Hill'], ['Roastery', '/', 'Roast next']],
}
