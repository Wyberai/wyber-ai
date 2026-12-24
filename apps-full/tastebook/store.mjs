// Sample activity and screens for the store pictures. The places are made up.
export default {
  async demo(api) {
    const a = await api('/places', 'POST', { name: 'Osteria Pina', area: 'Old Town', cuisine: 'italian', price: 3 })
    await api('/places', 'POST', { name: 'Bao Lane', area: 'Docks', cuisine: 'taiwanese', price: 2 })
    await api('/meals', 'POST', { place: a.id, dish: 'Cacio e pepe', score: 5, again: true, note: 'Sit by the window' })
  },
  screens: [['Places', '/', 'Osteria Pina'], ['Add', 'Add➕', 'A place to try'], ['Share', 'Share💌', 'Favourites for friends']],
}
