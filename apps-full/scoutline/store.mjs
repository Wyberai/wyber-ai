// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/players')
    const people = [['Jay Morton', 2004, 'Winger', [8, 9, 6, 7], 2], ['Luis Pardo', 2001, 'Centre back', [6, 6, 8, 9], 2], ['Femi Adeyemi', 2003, 'Midfield', [8, 7, 8, 8], 1], ['Sam Whitlock', 1999, 'Keeper', [7, 5, 7, 8], 0]]
    for (const [name, born, position, [technique, pace, reading, attitude], looks] of people) {
      const { id } = await api('/players', 'POST', { name, born, position, team: 'Local league' })
      for (let i = 0; i < looks; i++) await api(`/players/${id}/reports`, 'POST', { match: 'Cup tie', date: today, technique, pace, reading, attitude, verdict: 'follow', words: 'Composed and quick to see the pass.' })
      if (name === 'Jay Morton') await api(`/players/${id}/stage`, 'POST', { stage: 'trial' })
    }
  },
  screens: [['Players', '/', 'Jay Morton']],
}
