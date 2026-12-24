// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { open: '8', close: '22', most: '10' })
    const d = await api('/club')
    const next = new Date(Date.parse(d.today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
    const players = []
    for (const [i, name] of ['Ash Kerr', 'Bea Novak', 'Cal Idris', 'Dia Rossi'].entries()) players.push(await api('/public/join', 'POST', { name, email: `c${i}@example.test`, level: i }))
    for (const [p, c, hour, spaces] of [[0, 0, 9, 0], [1, 1, 10, 1], [2, 2, 9, 3], [3, 0, 11, 0], [0, 3, 12, 1], [1, 2, 13, 0]]) await api('/public/me/' + players[p].token, 'POST', { action: 'book', court: d.courts[c].id, date: next, hour, spaces })
    for (const [c, hour] of [[1, 9], [1, 11], [3, 8]]) await api('/block', 'POST', { court: d.courts[c].id, date: d.today, hour, note: 'Junior coaching' })
    for (const [c, hour] of [[0, 14], [2, 15], [0, 17]]) await api('/block', 'POST', { court: d.courts[c].id, date: d.today, hour, note: 'League match' })
  },
  screens: [['Sign up', '/?join', 'Book a court'], ['Courts', '/', 'Junior coaching']],
}
