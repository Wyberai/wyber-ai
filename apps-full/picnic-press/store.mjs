// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const m = await api('/public/menu')
    for (const [i, name] of ['Esme Carter', 'Luca Ferri', 'Aisha Bello'].entries()) await api('/public/order', 'POST', { hamper: m.hampers[i % m.hampers.length].id, date: m.first, slot: m.slots[i], qty: 1 + (i % 2), name, email: `n${i}@example.test`, card: i ? '' : 'Happy birthday, Jo' })
  },
  screens: [['Menu', '/?menu', 'Hampers packed this morning'], ['Packing', '/', 'Packing'], ['Pantry', 'Pantry', 'Can still pack']],
}
