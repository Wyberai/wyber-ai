// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/starters', 'POST', {})
    const d = await api('/practice')
    for (const bpm of [62, 68, 76]) await api(`/drills/${d.drills[1].id}/play`, 'POST', { bpm, clean: true })
  },
  screens: [['Ten', '/', 'Played clean'], ['Drills', 'Drills🎼', 'Add a drill'], ['Me', 'Me⚙', 'home screen']],
}
