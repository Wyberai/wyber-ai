// Sample activity and screens for the store pictures. Addresses are made up.
export default {
  async demo(api) {
    const f = await api('/public/firm')
    await api('/public/jobs', 'POST', { service: f.services[0].id, name: 'Ada Pryce', email: 'ada@example.test', phone: '07000 000000', address: '4 Mill Terrace', what: 'Two tiles in the garden after the wind.', leaking: false })
    await api('/public/jobs', 'POST', { service: f.services[6].id, name: 'Col Nash', email: 'col@example.test', phone: '07000 000001', address: '19 Fold Lane', what: 'Water through the bedroom ceiling.', leaking: true })
  },
  screens: [['Site', '/', 'next storm'], ['Board', '/?admin', 'Fold Lane'], ['Prices', 'Services', 'Full re-slate']],
}
