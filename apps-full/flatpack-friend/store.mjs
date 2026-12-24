// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/pieces')
    const by = (n) => d.pieces.find((p) => p.name === n).id
    for (const [i, [name, items]] of [['Olive Grant', { [by('Wardrobe')]: 1 }], ['Kofi Mensah', { [by('Desk')]: 1, [by('Bookcase')]: 2 }], ['Priya Nair', { [by('Double bed')]: 1 }]].entries()) { const o = await api('/public/openings', 'POST', { items }); await api('/public/book', 'POST', { items, date: o.days[0].date, half: o.days[0].halves[0], name, email: `f${i}@example.test`, address: `${i + 3} Mill Lane` }) }
  },
  screens: [['Book', '/?quote', 'Assembly booked for delivery day'], ['Diary', '/', 'Olive Grant'], ['Fitters and items', 'Fitters and items', 'Ravi']],
}
