// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, model, width] of [[0, 'Luca Ferri', 'Brick build', 220], [1, 'Jess Abbott', 'Garden kit', 140]]) await api('/public/projects', 'POST', { name, model, width, pizzas: 3, clear: 120, surface: i ? 'Timber deck' : 'Concrete slab', postcode: 'AB1 2CD', phone: '07000 000000', email: `v${i}@example.test` })
  },
  screens: [['Site', '/', 'built to stay'], ['Ovens', '/?admin', 'Luca Ferri']],
}
