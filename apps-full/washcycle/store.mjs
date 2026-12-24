// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const made = []
    for (const [name, items, express] of [['R. Adeyemi', [['wash', 6.5]]], ['M. Kowalski', [['wash', 14], ['duvet', 1]]], ['J. Park', [['shirt', 5]], true], ['L. Fontaine', [['wash', 4]]], ['D. Moyo', [['suit', 1], ['shirt', 2]]], ['S. Haddad', [['wash', 7]], true]]) made.push((await api('/orders', 'POST', { name, phone: '555 01' + (10 + made.length), express: !!express, items: items.map(([id, qty]) => ({ id, qty })) })).number)
    await api('/machines/w1/load', 'POST', { order: made[0] })
    await api('/machines/w3/load', 'POST', { order: made[1] })
    await api(`/orders/${made[4]}/ready`, 'POST', { shelf: 'B2' })
    await api(`/orders/${made[4]}/pay`, 'POST', { method: 'card' })
    await api(`/orders/${made[4]}/collect`, 'POST', {})
    await api(`/orders/${made[2]}/ready`, 'POST', { shelf: 'A1' })
  },
  screens: [['Tickets', '/', 'Kowalski'], ['Till', 'Till', 'Still to be paid'], ['Settings', 'Settings', 'Price list']],
}
