// Sample activity and screens for the store pictures. Families are made up.
export default {
  async demo(api) {
    await api('/public/calls', 'POST', { name: 'R. Whitlock', phone: '07000 000000', message: 'Would like to understand woodland burial.' })
    const r = await api('/families', 'POST', { remembering: 'Edith Marsh', contact: 'Paul Marsh', phone: '07000 000001' })
    const d = await api('/desk')
    for (const i of [1, 5, 6]) await api(`/families/${r.id}`, 'POST', { what: 'add', price: d.prices[i].id })
    await api(`/families/${r.id}`, 'POST', { what: 'date', date: new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10), time: '11:30' })
  },
  screens: [['Site', '/', 'hard time'], ['Calls', '/?admin', 'R. Whitlock'], ['Families', 'Families', 'Edith Marsh']],
}
