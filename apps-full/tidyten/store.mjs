// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/home')
    const s = d.spots[0]
    await api(`/spots/${s.id}/start`, 'POST', {})
    await api(`/spots/${s.id}/stop`, 'POST', { finished: true })
  },
  screens: [['Go', '/', 'Start ten minutes'], ['Spots', 'Spots🗄', 'Add a spot'], ['Week', 'Week📊', 'Who did it']],
}
