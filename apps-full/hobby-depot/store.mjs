// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/kits')
    const have = d.kits.filter((k) => k.stage === 'in stock')
    for (const [i, name] of ['Hana Petrov', 'Marcus Bell', 'Ines Duarte'].entries()) await api('/public/order', 'POST', { name, email: `h${i}@example.test`, address: `${i + 2} Orchard Walk`, items: { [have[i % have.length].id]: 1 } })
  },
  screens: [['Shop', '/?kits', 'Kits for a rainy weekend'], ['To send', '/', 'Hana Petrov'], ['Kits', 'Kits', 'Cross-stitch fox']],
}
