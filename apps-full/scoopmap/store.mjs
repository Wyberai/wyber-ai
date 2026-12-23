// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/parlours', 'POST', { name: 'Gelato Baldi', town: 'Whitby', season: 'Easter to October' })
    const [p] = (await api('/map')).parlours
    for (const flavour of ['pistachio', 'salted caramel', 'blackcurrant']) await api('/scoops', 'POST', { parlour: p.id, flavour })
    const d = await api('/map')
    await api(`/scoops/${d.scoops[0].id}/taste`, 'POST', { score: 9, words: 'Sharp and good' })
  },
  screens: [['List', '/', 'Want to try'], ['Best', 'Best🏆', 'Scoops you tasted'], ['Parlours', 'Parlours🏪', 'Add a parlour']],
}
