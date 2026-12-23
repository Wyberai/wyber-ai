// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const make = async (title, party, value, ends) => (await api('/contracts', 'POST', { title, party, value, ends, notice: 60, auto: true, body: `1. Parties. This agreement is between Fernway Studio and ${party}.\n2. Services. As described in the schedule.\n3. Term. Until the end date, renewing yearly unless notice is given.` })).id
    const a = await make('Studio lease', 'Alder Property', 2400000, later(75))
    await api(`/contracts/${a}/submit`, 'POST', {}); await api(`/contracts/${a}/approve`, 'POST', {})
    await api(`/contracts/${a}/send`, 'POST', { signers: [{ name: 'Alder', email: 'a@example.test' }] })
    const b = await make('Design retainer', 'Northstar Foods', 1800000, later(300))
    await api(`/contracts/${b}/submit`, 'POST', {})
    await make('Photography licence', 'Maren Holt', 90000, later(200))
  },
  screens: [['Contracts', '/', 'Studio lease']],
}
