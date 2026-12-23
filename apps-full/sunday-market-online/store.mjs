// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/market')
    const goods = d.stalls.flatMap((s) => s.goods)
    for (const [i, name] of ['Hattie Boyle', 'Ravi Menon', 'Elsa Brandt'].entries()) await api('/public/order', 'POST', { name, email: `m${i}@example.test`, items: { [goods[i].id]: 1, [goods[i + 3].id]: 2 } })
  },
  screens: [['Market', '/?market', 'Stalls you can order from midweek'], ['Tent', '/', 'Hattie Boyle'], ['Stalls', 'Stalls', 'The Honey Cart']],
}
