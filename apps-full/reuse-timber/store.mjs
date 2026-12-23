// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/yard')
    for (const [i, name] of ['Morwenna Tate', 'Josef Kral'].entries()) await api('/public/hold', 'POST', { name, email: `w${i}@example.test`, delivery: 'Collect', items: [{ stack: d.stacks[i].id, qty: 3 + i * 3 }] })
  },
  screens: [['Yard', '/?yard', 'Salvaged boards with a history'], ['Office', '/', 'Morwenna Tate'], ['New stack', 'New stack', 'Where it came from']],
}
