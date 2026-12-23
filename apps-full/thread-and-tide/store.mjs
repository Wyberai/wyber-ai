// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const s = await api('/public/shop')
    const by = (n) => s.garments.find((g) => g.name === n).id
    const names = ['Uma Bright', 'Vik Shore', 'Wen Lark', 'Xia Moss', 'Yara Finch', 'Zed Cole']
    for (const [i, [g, size]] of [['Harbour overshirt', 'M'], ['Dune trousers', 'S'], ['Salt jumper', 'L'], ['Kelp dress', 'S'], ['Kelp dress', 'M'], ['Kelp dress', 'M']].entries()) await api('/public/order', 'POST', { garment: by(g), size, name: names[i], email: `t${i}@example.test`, address: `${i + 1} Quay Row` })
  },
  screens: [['Shop', '/?shop', 'Harbour overshirt'], ['Orders', '/', 'Quay Row']],
}
