// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const on = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    for (const [i, name, items] of [[5, 'H. Okafor', { Sofa: 1, 'Double bed and mattress': 2, Wardrobe: 2, 'Packing box': 40 }], [8, 'Studio Lark', { Desk: 6, Chair: 10, Bookcase: 4 }]]) await api('/public/moves', 'POST', { items, date: on(i), name, phone: '07000 000000', email: `m${i}@example.test`, from: '14 Canal Street', to: '3 Beacon Hill', miles: 7 })
  },
  screens: [['Site', '/', 'unscratched'], ['Diary', '/?admin', 'H. Okafor'], ['Rates', 'Rates', 'Per cubic metre']],
}
