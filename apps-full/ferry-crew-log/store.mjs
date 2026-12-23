// Sample activity and screens for the store pictures. The vessel is made up.
export default {
  async demo(api) {
    await api('/vessels', 'POST', { name: 'MV Heron' })
    const d = await api('/deck')
    const [v] = d.vessels
    for (const i of v.items) await api(`/items/${i.id}/result`, 'POST', { ok: true })
    await api(`/vessels/${v.id}/sail`, 'POST', { to: 'North Quay', aboard: 34 })
    await api(`/items/${v.items[5].id}/result`, 'POST', { ok: false, note: 'Loose matting by the stairs' })
  },
  screens: [['Deck', '/', 'MV Heron'], ['Log', 'Log📓', 'Sailings'], ['Setup', 'Setup🛠', 'Add a vessel']],
}
