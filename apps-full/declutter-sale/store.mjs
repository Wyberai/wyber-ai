// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [title, price, about] of [['Oak side table', 3500, 'One ring mark on top'], ['Child bike, 16 inch', 2000, 'New tyres'], ['Box of paperbacks', 500, 'About thirty']]) await api('/listings', 'POST', { title, price, about })
    const d = await api('/sale')
    await api(`/public/stall/${d.listings[0].id}/offer`, 'POST', { name: 'A neighbour', email: 'neighbour@example.test', amount: 400 })
  },
  screens: [['Stall', '/', 'Oak side table'], ['Add', 'Add📷', 'List something'], ['Buyers', '/?stall', 'Make an offer']],
}
