// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, type, address] of [[0, 'Dee Marwood', 'Rear dormer', '14 Alder Row'], [1, 'Sam Okonta', 'Roof light room', '3 Kiln Lane']]) await api('/public/jobs', 'POST', { name, type, address, height: 235, phone: '07000 000000', email: `l${i}@example.test` })
    const j = (await api('/yard')).jobs.find((x) => x.name === 'Dee Marwood')
    await api(`/jobs/${j.id}`, 'POST', { what: 'survey', height: 238, pitch: 40 })
    await api(`/jobs/${j.id}`, 'POST', { what: 'quote', price: 3850000, extras: [{ name: 'Ensuite add-on', price: 620000 }] })
  },
  screens: [['Site', '/', 'earn their keep'], ['Jobs', '/?admin', 'Dee Marwood'], ['Money', 'Money', 'Nothing outstanding']],
}
