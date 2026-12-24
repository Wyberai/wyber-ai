// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const s = await api('/public/plants?light=2')
    for (const [i, name] of ['Monstera', 'Snake plant', 'Calathea'].entries()) await api('/public/reserve', 'POST', { plant: s.plants.find((p) => p.name === name).id, name: ['Priya', 'Rhys', 'Sol'][i], email: `p${i}@example.test`, room: ['Study', 'Hall', 'Kitchen'][i] })
    const d = await api('/shop')
    await api('/reserved/' + d.reserved[0].id, 'POST', { step: 'collected' })
  },
  screens: [['Finder', '/?plants', 'Monstera'], ['Shop', '/', 'Set aside']],
}
