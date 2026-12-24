// Sample activity and screens for the store pictures. Makers and buyers are made up.
export default {
  async demo(api) {
    await api('/makers', 'POST', { name: 'Hana Corre', share: 60 })
    await api('/makers', 'POST', { name: 'Tobias Wren', share: 55 })
    const { makers } = await api('/office')
    for (const [m, title, medium, price, size, hue] of [[0, 'Low Water', 'Painting', 68000, '60 x 80 cm', 205], [1, 'Salt Jar', 'Ceramic', 9500, '22 cm tall', 30], [0, 'North Quay', 'Painting', 42000, '40 x 50 cm', 170], [1, 'Gannets', 'Print', 6500, 'A3', 340]]) await api('/works', 'POST', { maker: makers[m].id, title, medium, price, size, hue })
    const { today, works } = { ...(await api('/public/gallery')), today: (await api('/office')).today }
    const later = new Date(today + 'T12:00:00Z'); later.setUTCDate(later.getUTCDate() + 9)
    await api('/events', 'POST', { title: 'Winter Light', date: later.toISOString().slice(0, 10), places: 40 })
    await api('/public/reserve', 'POST', { work: works.find((w) => w.title === 'Low Water').id, name: 'S. Imrie', phone: '07000 000000', email: 'g@example.test', delivery: 'collect', months: 6 })
  },
  screens: [['Site', '/', 'within sight of the sea'], ['Sales', '/?admin', 'S. Imrie'], ['Wall', 'Wall', 'Hang a piece']],
}
