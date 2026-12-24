// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { token } = await api('/public/join', 'POST', { name: 'Imogen Reed', email: 'i@example.test' })
    const card = await api('/public/card/' + token)
    await api('/stamp', 'POST', { cafe: card.cards[0].id, code: card.code, count: 5 })
    await api('/stamp', 'POST', { cafe: card.cards[1].id, code: card.code, count: 3 })
  },
  screens: [['Join', '/?join', 'Get your card'], ['Counter', '/', 'Imogen Reed'], ['Cards', 'Cards🎟', 'Customers join at']],
}
