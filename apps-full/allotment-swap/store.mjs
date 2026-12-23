// Sample activity and screens for the store pictures. Names are made up.
const screens = [['Board', '/', 'Courgettes'], ['Growers', 'Growers🧑‍🌾', 'Plot holders'], ['Swap', '/', 'Got too much']]
export default {
  async demo(api) {
    const a = (await api('/public/join', 'POST', { name: 'Bea', plot: '14' })).token
    const b = (await api('/public/join', 'POST', { name: 'Raj', plot: '9' })).token
    let d = await api('/board')
    for (const g of d.growers) await api(`/growers/${g.id}`, 'POST', {})
    await api(`/public/me/${a}`, 'POST', { what: 'offer', veg: 'Courgettes', qty: 6, unit: 'courgettes', where: 'Box by the green shed', days: 3 })
    await api(`/public/me/${b}`, 'POST', { what: 'offer', veg: 'Runner beans', qty: 4, unit: 'bags', where: 'Plot 9 bench', days: 2 })
    d = await api('/board')
    await api(`/public/me/${b}`, 'POST', { what: 'claim', offer: d.offers.find((o) => o.what === 'Courgettes').id, qty: 2 })
    screens[2][1] = `/?g=${b}`
  },
  screens,
}
