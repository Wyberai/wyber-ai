// Sample activity and screens for the store pictures. Addresses are made up.
export default {
  async demo(api) {
    const f = await api('/public/firm')
    const w = f.windows[0]
    await api('/public/visits', 'POST', { service: f.services[6].id, date: w.date, window: w.window, name: 'L. Barr', email: 'lb@example.test', phone: '07000 000000', address: '8 Kiln Row', what: 'Annual landlord report before new tenants.' })
    await api('/public/visits', 'POST', { service: f.services[0].id, name: 'P. Iyer', email: 'pi@example.test', phone: '07000 000001', address: '31 Weir Street', what: 'Kitchen socket is brown and smells.', signs: ['Burning smell or scorch marks'] })
  },
  screens: [['Site', '/', 'explained first'], ['Board', '/?admin', 'Weir Street'], ['Prices', 'Services', 'Full rewire']],
}
