// Sample activity and screens for the store pictures.
const screens = [['Round', '/', '14 Orchard Lane'], ['Customer', '/', 'Coming up'], ['Again', '/', 'doorsteps']]
export default {
  async demo(api) {
    for (const [address, name, note] of [['14 Orchard Lane', 'Haines', 'Left of the step'], ['16 Orchard Lane', 'Okafor', ''], ['2 Mill Court', 'Lindqvist', 'Crate by the gate']]) await api('/houses', 'POST', { address, name, note })
    const d = await api('/houses')
    for (const [i, x] of d.houses.entries()) await api(`/houses/${x.id}/order`, 'POST', { good: d.goods[i].id, qty: 2, days: [0, 1, 2, 3, 4, 5, 6] })
    await api(`/drops/${d.houses[1].id}/delivered`, 'POST', {})
    screens[1][1] = `/?house=${d.houses[0].token}`
  },
  screens,
}
