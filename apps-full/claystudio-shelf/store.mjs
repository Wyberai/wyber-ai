// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/shelf')
    await api('/public/reserve', 'POST', { piece: d.pieces[0].id, name: 'Margot Ellis', email: 'm1@example.test' })
    await api('/public/reserve', 'POST', { piece: d.pieces[0].id, name: 'Theo Barnes', email: 'm2@example.test' })
    await api('/public/commission', 'POST', { maker: d.makers[0].id, name: 'Lucia Ferrer', email: 'm3@example.test', brief: 'Six soup bowls to match', budget: 18000 })
  },
  screens: [['Shelf', '/?shelf', 'Studio pottery, one of each'], ['Studio', '/', 'Margot Ellis'], ['Makers', 'Makers', 'Lucia Ferrer']],
}
