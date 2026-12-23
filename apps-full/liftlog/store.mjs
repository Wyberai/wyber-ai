// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/today')
    await api('/start', 'POST', { routine: d.routines[0].id })
    for (const [exercise, grams, reps] of [['Bench press', 60000, 8], ['Bench press', 62500, 6]]) await api('/sets', 'POST', { exercise, grams, reps })
    await api('/finish', 'POST', {})
    await api('/start', 'POST', { routine: d.routines[0].id })
    await api('/sets', 'POST', { exercise: 'Bench press', grams: 65000, reps: 6 })
  },
  screens: [['Train', '/', 'Finish workout'], ['Progress', 'Progress📈', 'Personal bests'], ['Routines', 'Routines📋', 'New routine']],
}
