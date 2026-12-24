// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/breathe')
    for (const [i, before, after] of [[0, 4, 2], [1, 5, 2], [0, 3, 2]]) {
      const g = await api('/goes', 'POST', { pattern: d.patterns[i].id, before })
      await api(`/goes/${g.id}`, 'POST', { after })
    }
  },
  screens: [['Breathe', '/', 'Tap to begin'], ['Helps', 'Helps💚', 'How much lighter after'], ['Patterns', 'Patterns✏', 'Your own pattern']],
}
