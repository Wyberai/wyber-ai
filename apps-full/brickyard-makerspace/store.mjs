// Sample activity and screens for the store pictures. Members are made up.
export default {
  async demo(api) {
    const s = await api('/public/space')
    const x = new Date(s.today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 3)
    for (const [i, name, plan] of [[0, 'Femi Adebayo', 'Full member'], [1, 'Greta Hall', 'Evening member']]) await api('/public/members', 'POST', { name, plan, machine: s.machines[i].id, date: x.toISOString().slice(0, 10), interest: 'A bookshelf', phone: '07000 000000', email: `n${i}@example.test` })
  },
  screens: [['Site', '/', 'Borrow a workshop'], ['Floor', '/?admin', 'Femi Adebayo'], ['Members', 'Members', 'Greta Hall']],
}
