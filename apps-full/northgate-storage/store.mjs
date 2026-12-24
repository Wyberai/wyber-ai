// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const s = await api('/public/store')
    for (const [i, name, size] of [[0, 'R. Okafor', 2], [1, 'M. Teller', 0]]) await api('/public/reserve', 'POST', { size: s.sizes[size].id, start: s.today, name, signature: name, agree: true, phone: '07000 000000', email: `n${i}@example.test` })
    const d = await api('/office')
    await api(`/lets/${d.lets[0].id}`, 'POST', { what: 'movein' })
  },
  screens: [['Site', '/', 'yours to visit'], ['Lets', '/?admin', 'R. Okafor'], ['Units', 'Units', 'M. Teller']],
}
