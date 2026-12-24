// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, piece, address] of [[0, 'R. Castell', 'Garden gate', '2 Forge Row'], [1, 'Mina Rao', 'Fire basket', '11 Well Street']]) await api('/public/commissions', 'POST', { name, piece, address, idea: 'Something plain and solid.', phone: '07000 000000', email: `f${i}@example.test` })
    const d = await api('/forge')
    const j = d.jobs.find((x) => x.name === 'R. Castell')
    await api(`/commissions/${j.id}`, 'POST', { what: 'visit', date: d.today })
    await api(`/commissions/${j.id}`, 'POST', { what: 'drawing', width: 100, height: 110, bars: 9, top: 'Arched', price: 98000, note: 'Arched top with ball finials.' })
  },
  screens: [['Site', '/', 'close properly'], ['Jobs', '/?admin', 'R. Castell']],
}
