// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/bags')
    await api('/trips', 'POST', { name: 'Lisbon', leaves: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), nights: 4, kits: [d.kits[0].id, d.kits[1].id] })
    const t = (await api('/bags')).trips[0]
    for (const [i, x] of t.things.slice(0, 6).entries()) await api(`/things/${x.id}`, 'POST', { state: i < 4 ? 'packed' : 'found' })
  },
  screens: [['Pack', '/', 'Lisbon'], ['Trips', 'Trips🗺', 'Plan a trip'], ['Kits', 'Kits🧰', 'Add or replace']],
}
