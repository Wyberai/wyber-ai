// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/seeds')
    const have = d.seeds.filter((s) => s.stage !== 'next season')
    for (const [i, name] of ['Poppy Wren', 'Idris Cole', 'Maya Sorensen'].entries()) await api('/public/order', 'POST', { name, email: `g${i}@example.test`, address: `${i + 8} Kestrel Close`, items: { [have[i % have.length].id]: 2, [have[(i + 1) % have.length].id]: 1 } })
  },
  screens: [['Shop', '/?seeds', 'Seeds matched to your window'], ['Post', '/', 'Poppy Wren'], ['Seed lots', 'Seed lots', 'ONI24']],
}
