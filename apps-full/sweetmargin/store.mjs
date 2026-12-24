// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { cakes } = await api('/public/cakes')
    for (const [i, [name, servings, message]] of [['Celebration sponge', 16, 'Happy 40th Jo'], ['Chocolate drip', 20, ''], ['Carrot and pecan', 12, 'Well done'], ['Celebration sponge', 30, 'Congratulations']].entries()) { const c = cakes.find((x) => x.name === name); const q = await api(`/public/cakes/${c.id}?servings=${servings}`); await api('/public/order', 'POST', { cake: c.id, servings, message, date: q.dates[i], allergies: i === 1 ? 'nuts' : 'none', name: ['Ana', 'Bo', 'Cy', 'Di'][i] + ' Hart', email: `s${i}@example.test`, phone: '555 0100' }) }
    const k = await api('/kitchen')
    for (const o of k.orders.slice(0, 2)) await api('/orders/' + o.id, 'POST', { step: 'deposit' })
  },
  screens: [['Cakes', '/?cakes', 'Chocolate drip'], ['Orders', '/', 'Happy 40th']],
}
