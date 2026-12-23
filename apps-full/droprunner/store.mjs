// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/stops', 'POST', { name: 'Fern & Co', address: '31 Station Parade', parcels: 4, note: 'Side door' })
  },
  screens: [['Round', '/', 'Corner Pharmacy'], ['Add', 'Add＋', 'New stop'], ['Me', 'Me⚙', 'home screen']],
}
