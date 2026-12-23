// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/pitches', 'POST', { name: 'Market Cross', rules: 'No amps after 6', max_minutes: 60 })
    for (const title of ['Harbour Lights', 'Paper Boats']) await api('/songs', 'POST', { title })
    const d = await api('/tour')
    await api('/sets_', 'POST', { pitch: d.pitches[0].id, date: d.today, time: '10:00', minutes: 45 })
    await api('/sets_', 'POST', { pitch: d.pitches[0].id, date: d.today, time: '14:00', minutes: 45 })
    await api(`/sets_/${(await api('/tour')).coming[0].id}/finish`, 'POST', { cash: 4350, card: 1200, crowd: 40, weather: 'Bright' })
  },
  screens: [['Sets', '/', 'Market Cross'], ['Pays', 'Pays🎩', 'Per hour, by pitch'], ['Audience', '/?gigs', 'Catch us next']],
}
