// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/artists', 'POST', { name: 'Ife Adeyemi', email: 'i@example.test', share: 60, bio: 'Works from the coast.' })
    await api('/artists', 'POST', { name: 'Jonas Berg', email: 'j@example.test', share: 55, bio: 'Letterpress and screen.' })
    const { artists } = await api('/artists')
    for (const [i, [title, edition, price, colours]] of [['Low Tide', 20, 18000, '#1f4e6b #e8a33d #f1e7d2'], ['Two Chimneys', 12, 24000, '#27313a #c4462f #e9ddc9'], ['Orchard Rows', 30, 9500, '#2f5a3a #d8c24a #efe9d8'], ['Night Ferry', 2, 32000, '#121a3a #d9698a #cfd8e8']].entries()) await api('/works', 'POST', { artist: artists[i % 2].id, title, edition, price, colours, medium: 'Screen print', size: '50 × 70 cm', year: 2026 })
    const w = await api('/public/wall')
    const by = (t) => w.works.find((x) => x.title === t).id
    for (const [t, name] of [['Night Ferry', 'Kai'], ['Night Ferry', 'Liv'], ['Low Tide', 'Mo']]) await api('/public/reserve', 'POST', { work: by(t), name, email: name + '@example.test' })
    const d = await api('/gallery')
    await api(`/prints/${d.reserved[0].id}/sold`, 'POST', {})
  },
  screens: [['The wall', '/?wall', 'Low Tide'], ['Desk', '/', 'Reserved']],
}
