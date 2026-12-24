// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { token } = await api('/public/join', 'POST', { name: 'Rosa Quintero', email: 'h1@example.test', street: 'Larch Row' })
    const c = await api('/circle')
    await api(`/homes/${c.homes.find((x) => x.name === 'Rosa Quintero').id}/vouch`, 'POST', { on: true })
    await api('/public/home/' + token, 'POST', { action: 'care', care: 'One old dog, walk at eight and six.' })
    const next = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    await api('/public/home/' + token, 'POST', { action: 'ask', starts: next(5), ends: next(8) })
  },
  screens: [['Join', '/?join', 'Your pets fed, your plants watered'], ['Sits', '/', 'Rosa Quintero'], ['Homes', 'Homes', 'Old Mr Bassey']],
}
