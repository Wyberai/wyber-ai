// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/eaters', 'POST', { name: 'Mia', avoids: ['peanuts', 'sesame'] })
    await api('/eaters', 'POST', { name: 'Raj', avoids: ['milk'] })
    await api('/places', 'POST', { name: 'The Bay Kitchen', town: 'Whitby' })
    const [p] = (await api('/table')).places
    for (const [name, contains, traces] of [['Grilled hake', ['fish'], []], ['Satay bowl', ['peanuts', 'soya'], []], ['Flatbread', ['gluten'], ['sesame']]]) await api(`/places/${p.id}/dishes`, 'POST', { name, contains, traces })
  },
  screens: [['Eat', '/', 'Grilled hake'], ['Card', 'Card🪪', 'TELL THE CHEF'], ['People', 'People👥', 'Add or change a person']],
}
