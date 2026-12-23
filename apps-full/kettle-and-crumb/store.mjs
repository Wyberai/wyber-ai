// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { bakes } = await api('/public/bread')
    for (const [i, name] of ['Mara', 'Noor', 'Otis', 'Pia'].entries()) await api('/public/reserve', 'POST', { name, email: name + '@example.test', bake: bakes[i % bakes.length].id, qty: 2 })
  },
  screens: [['Reserve', '/?bread', 'Country sourdough'], ['Next bake', '/', 'To collect today'], ['Bake sheet', 'Next bake', 'Country sourdough']],
}
