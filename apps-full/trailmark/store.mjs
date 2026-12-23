// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const a = await api('/walks', 'POST', { name: 'Reservoir loop', area: 'High Moor', metres: 8400, climb: 180 })
    await api('/walks', 'POST', { name: 'Three bridges', area: 'River valley', metres: 12500, climb: 260 })
    const track = Array.from({ length: 40 }, (_, i) => [54.1 + Math.sin(i / 6.4) * 0.008, -2.1 + Math.cos(i / 6.4) * 0.014 + Math.sin(i / 3) * 0.002])
    await api(`/walks/${a.id}/walked`, 'POST', { minutes: 118, weather: 'Bright and windy', stars: 5, track })
  },
  screens: [['Walks', '/', 'Reservoir loop'], ['Record', 'Record📍', 'Start recording'], ['Year', 'Year⛰', 'Metres climbed']],
}
