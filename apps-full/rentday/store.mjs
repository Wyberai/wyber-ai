// Sample activity and screens for the store pictures. Names are made up.
const screens = [['Rent', '/', 'Flat 2'], ['Repairs', 'Repairs🔧', 'Boiler'], ['Tenant', '/', 'I have paid']]
export default {
  async demo(api) {
    const start = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10)
    await api('/lets', 'POST', { home: 'Flat 2, Mill Row', tenant: 'R. Okonjo', rent: 95000, day: 1, start })
    const d = await api('/book')
    const url = `/public/tenant/${d.lets[0].token}`
    await api(url, 'POST', { what: 'paid', amount: 95000, ref: 'MILL2' })
    await api(url, 'POST', { what: 'repair', text: 'Boiler losing pressure', urgent: true })
    screens[2][1] = `/?t=${d.lets[0].token}`
  },
  screens,
}
