// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [customer, title, lines, act] of [['Priya Shah', 'New kitchen', [{ name: 'Base unit', qty: 6, price: 22000 }, { name: 'Oak worktop', qty: 4, price: 14000, unit: 'metre' }, { name: 'Under-cabinet lighting', qty: 1, price: 18000, optional: true }], 'accept'], ['Tom Alder', 'Fitted wardrobes', [{ name: 'Labour', qty: 24, price: 6500, unit: 'hour' }], 'send'], ['Ines Moreau', 'Garden studio doors', [{ name: 'Labour', qty: 10, price: 6500 }], null]]) {
      const { number } = await api('/quotes', 'POST', { customer, title, email: customer.split(' ')[0].toLowerCase() + '@example.test', deposit: 30, lines })
      if (!act) continue
      await api(`/quotes/${number}/send`, 'POST', {})
      if (act === 'accept') { const q = await api('/quotes/' + number); await api('/public/quote/' + q.token, 'POST', { accept: true, signed: customer, version: 1 }) }
    }
  },
  screens: [['Quotes', '/', 'New kitchen'], ['Price book', 'Price book', 'Oak worktop'], ['Reports', 'Reports', 'Win rate']],
}
