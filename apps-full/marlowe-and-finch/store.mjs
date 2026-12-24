// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    const f = await api('/public/firm')
    await api('/public/matters', 'POST', { service: f.services[0].id, call: f.calls[0], name: 'Harriet Vale', email: 'hv@example.test', phone: '07000 000000', others: '', about: 'First will, two children.' })
    await api('/public/matters', 'POST', { service: f.services[4].id, call: f.calls[1], name: 'Tom Ashby', email: 'ta@example.test', phone: '07000 000001', others: 'Harriet Vale', about: 'Buying number 12.' })
  },
  screens: [['Site', '/', 'about your will'], ['Desk', '/?admin', 'Tom Ashby'], ['Fees', 'Fees', 'Mirror wills']],
}
