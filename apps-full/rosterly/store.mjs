// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const people = []
    for (const name of ['Priya Shah', 'Tom Alder', 'Ines Moreau']) people.push((await api('/people', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test', password: 'preview-only-pass' })).id)
    const today = new Date().toLocaleDateString('en-CA')
    const { from } = await api('/week?date=' + today)
    for (let i = 0; i < 7; i++) {
      const d = new Date(from + 'T12:00:00'); d.setDate(d.getDate() + i)
      const date = d.toLocaleDateString('en-CA')
      for (const [k, stationId] of ['kitchen', 'floor', 'bar'].entries()) {
        const userId = (i + k) % 7 === 3 ? '' : people[(i + k) % 3]
        await api('/shifts', 'POST', { date, start: 600 + k * 60, finish: 1080 + k * 60, unpaid: 30, stationId, userId }).catch(() => api('/shifts', 'POST', { date, start: 600 + k * 60, finish: 1080 + k * 60, unpaid: 30, stationId }))
      }
    }
    await api('/publish', 'POST', { date: today })
  },
  screens: [['Rota', '/', 'Wage cost'], ['Team', 'Team', 'weekly limit'], ['Leave', 'Leave', 'Ask for leave']],
}
