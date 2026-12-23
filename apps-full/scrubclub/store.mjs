// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/book')
    const s = d.slots[0]
    for (const [i, [name, house, street]] of [['Ada Mori', '4', 'Elm Row'], ['Ben Fry', '17', 'Elm Row'], ['Cleo Hart', '2b', 'Mill Lane'], ['Dev Rao', '9', 'Quarry Street']].entries()) await api('/public/book', 'POST', { round: s.round, date: s.date, bags: 1 + (i % 2), house, street, name, email: `w${i}@example.test`, phone: '555 01' + i, notes: i === 2 ? 'Ring twice' : '' })
    let shop = await api('/shop')
    const kg = shop.prices.find((p) => p.unit === 'kg').id
    for (const [i, j] of shop.jobs.slice(0, 3).entries()) { await api(`/jobs/${j.id}/advance`, 'POST', { to: 'collected' }); if (i > 0) await api(`/jobs/${j.id}/advance`, 'POST', { to: 'washing', pieces: 18 + i, lines: { [kg]: 6.5 } }); if (i > 1) await api(`/jobs/${j.id}/advance`, 'POST', { to: 'ready', pieces: 18 + i }) }
  },
  screens: [['Book', '/?book', 'Wash and fold'], ['Shop floor', '/', 'Elm Row']],
}
