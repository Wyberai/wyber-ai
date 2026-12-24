// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    let first
    for (const [name, d, days, places, min, price] of [['Winter skills, Cairn Ridge', 30, 3, 8, 4, 48000], ['Toubkal winter ascent', 70, 6, 10, 6, 132000], ['Arctic circle ski tour', 110, 9, 12, 6, 289000]]) {
      const { id } = await api('/trips', 'POST', { name, start: later(d), days, places, minimum: min, price, deposit: Math.round(price / 5), permits: 'Insurance', kit: 'Boots, Headtorch, Warm layers' })
      first ??= id
      for (let i = 0; i < (days === 3 ? 5 : 3); i++) {
        const c = await api(`/trips/${id}/clients`, 'POST', { name: ['Ines Prado', 'Tom Ashby', 'Yuki Mori', 'Dara Quinn', 'Sven Holm'][i], email: `c${i}@example.test` })
        if (i < (days === 3 ? 4 : 2)) await api(`/clients/${c.id}/pay`, 'POST', { amount: Math.round(price / 5) })
      }
    }
    await api('/gear', 'POST', { name: 'Ice axe', owned: 12 })
  },
  screens: [['Trips', '/', 'Cairn Ridge'], ['Kit store', 'Kit store', 'Ice axe'], ['Public trips', '/?trips', 'Toubkal']],
}
