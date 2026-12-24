// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { closed: '9', holdUntil: '23:59' })
    const d = await api('/public/desks')
    for (const [i, name] of ['Imani Clarke', 'Pavel Novak', 'Rosa Ibanez'].entries()) { const { token } = await api('/public/join', 'POST', { name, email: `m${i}@example.test` }); await api('/public/me/' + token, 'POST', { action: 'book', desk: d.desks[i * 2].id, date: d.date }) }
  },
  screens: [['Desks', '/?desks', 'A quiet desk for one day'], ['Floor', '/', 'Imani Clarke'], ['Desks list', 'Desks', 'Pavel Novak']],
}
