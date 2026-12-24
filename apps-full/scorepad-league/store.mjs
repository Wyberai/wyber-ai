// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, colour] of [['Canal Rovers', '#e0483e'], ['Dockers', '#3b82f6'], ['Mill Street', '#f59e0b'], ['Old Boys', '#a855f7'], ['Harriers', '#14b8a6'], ['Night Shift', '#ec4899']]) await api('/teams', 'POST', { name, captain: 'Captain', colour })
    const { today } = await api('/league')
    await api('/fixtures', 'POST', { start: today, days: 7 })
    const { fixtures } = await api('/league')
    for (const [i, m] of fixtures.filter((x) => x.date === today).entries()) await api(`/matches/${m.id}/result`, 'POST', { home: [4, 2, 3][i], away: [1, 2, 5][i] })
  },
  screens: [['Table', '/', 'Canal Rovers'], ['Fixtures', 'Fixtures', 'Round 1'], ['Public page', '/?league', 'Dockers']],
}
