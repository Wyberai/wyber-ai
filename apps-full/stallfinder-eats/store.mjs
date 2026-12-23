// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const m = await api('/market')
    for (const [i, [name, food, dish, price]] of [['Bao Barrow', 'Steamed buns', 'Pork belly bao', 850], ['Masala Wagon', 'Dosas and chaat', 'Paneer dosa', 900], ['Ember & Crust', 'Wood-fired flatbreads', 'Lamb flatbread', 1100]].entries()) { const { token } = await api('/trucks', 'POST', { name, food, email: `t${i}@example.test`, hygiene_until: '2030-01-01' }); await api('/public/truck/' + token, 'POST', { action: 'item', name: dish, price, veg: i === 1 }); await api('/public/truck/' + token, 'POST', { action: 'book', pitch: m.pitches[i].id, date: m.today, starts: '00:00', ends: '23:59' }); if (i < 2) await api('/public/truck/' + token, 'POST', { action: 'arrive' }) }
  },
  screens: [['Find', '/?find', 'Food trucks, where they are'], ['Pitches', '/', 'Bao Barrow'], ['Trucks', 'Trucks', 'Masala Wagon']],
}
