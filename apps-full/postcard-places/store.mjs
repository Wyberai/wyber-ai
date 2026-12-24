// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/places', 'POST', { name: 'Kyoto', country: 'Japan', why: 'Temple gardens in autumn', months: [10, 11], days: 7, cost: 180000 })
    await api('/places', 'POST', { name: 'Lofoten', country: 'Norway', why: 'Midnight sun', months: [6, 7], days: 5, cost: 120000 })
    await api('/places', 'POST', { name: 'Lisbon', country: 'Portugal', why: 'Trams and tiles', days: 3, cost: 45000 })
    const d = await api('/places')
    const by = (n) => d.places.find((p) => p.name === n).id
    await api(`/places/${by('Kyoto')}/vote`, 'POST', {})
    await api(`/places/${by('Lisbon')}/visited`, 'POST', { memory: 'Custard tarts on the hill at sunset' })
  },
  screens: [['Places', '/', 'Kyoto'], ['Add', 'Add➕', 'A new place'], ['Been', 'Been📮', 'visited']],
}
