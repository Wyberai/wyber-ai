// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    let f = await api('/public/firm')
    for (const [name, kind] of [['Ness Cakes', 'Sole trader'], ['Orrery Ltd', 'Company']]) { f = await api('/public/firm'); await api('/public/clients', 'POST', { name, kind, call: f.calls[0], phone: '07000 000000', email: `${kind[0]}@example.test` }) }
    const d = await api('/office')
    await api(`/clients/${d.clients[0].id}/plan`, 'POST', { plan: d.plans[0].id, rate: 25 })
    await api(`/clients/${d.clients[0].id}/filings`, 'POST', { what: 'Self assessment return', due: new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10), every: 12, needs: 'Bank statements\nReceipts\nMileage log' })
  },
  screens: [['Site', '/', 'deadline panic'], ['Dates', '/?admin', 'Self assessment return'], ['Clients', 'Clients', 'Orrery']],
}
