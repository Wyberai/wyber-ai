// Sample activity and screens for the store pictures. Makers are made up.
export default {
  async demo(api) {
    const s = await api('/public/studio')
    for (const [name, people] of [['Della Ross', 2], ['Kofi Ansah', 1]]) await api('/public/seats', 'POST', { run: s.runs[0].id, people, name, email: `${name.split(' ')[0]}@example.test` })
    const d = await api('/studio')
    for (const [i, what] of ['Wonky mug', 'Small bowl', 'Bud vase'].entries()) await api('/pots', 'POST', { seat: d.bench[i % d.bench.length].id, what, glaze: d.glazes[i] })
  },
  screens: [['Site', '/', 'lopsided'], ['Classes', '/?admin', 'Taster evening'], ['Shelf', 'Kiln shelf', 'Wonky mug']],
}
