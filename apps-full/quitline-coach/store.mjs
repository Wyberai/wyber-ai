// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    await api('/quit', 'POST', { date: day(19), perDay: 12, packPrice: 1100, why: 'To keep up with the kids on the stairs' })
    await api('/smoked', 'POST', { smoked: 2, date: day(12) })
    for (const trigger of ['coffee', 'coffee', 'stress', 'after a meal']) await api('/cravings', 'POST', { trigger, strength: 4 })
  },
  screens: [['Today', '/', 'in a row'], ['Patterns', 'Patterns📊', 'What sets them off'], ['Plan', 'Plan📝', 'Your plan']],
}
