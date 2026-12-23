// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, category, kg, cost] of [['Olympic bar 20 kg', 'weights', 20, 4000], ['Bumper pair 15 kg', 'weights', 30, 3000], ['Hex dumbbells 30 kg', 'weights', 60, 5000], ['Half rack', 'racks', 95, 12000], ['Cable crossover', 'machines', 180, 30000], ['Kettlebell 24 kg', 'weights', 24, 1500], ['Leg press', 'machines', 210, 25000]]) await api('/items', 'POST', { name, category, kg, cost, source: 'Gym closure' })
    const d = await api('/floor')
    for (const [i, x] of [...d.items].reverse().slice(0, 5).entries()) await api(`/items/${x.id}/test`, 'POST', { passed: d.checks[x.category], grade: ['A', 'B', 'C'][i % 3], price: 9000 + i * 4500, note: '' })
    const s = await api('/public/stock')
    await api('/public/reserve', 'POST', { item: s.items[0].id, name: 'Ola', email: 'o@example.test' })
  },
  screens: [['Shop', '/?stock', 'Half rack'], ['Floor', '/', 'Take in']],
}
