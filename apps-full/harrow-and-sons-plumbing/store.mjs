// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, work, urgency, address] of [[0, 'D. Mellor', 'Leak repair', 'Emergency', '4 Weir Terrace'], [1, 'F. Aziz', 'Boiler service', 'This week', '31 Orchard Rise']]) await api('/public/jobs', 'POST', { work, urgency, address, name, problem: 'Dripping under the sink.', phone: '07000 000000', email: `j${i}@example.test` })
    const d = await api('/dispatch')
    await api(`/jobs/${d.jobs[0].id}`, 'POST', { what: 'window', plumber: d.plumbers[1].id, date: d.today, slot: d.slots[2] })
  },
  screens: [['Site', '/', 'back today'], ['Queue', '/?admin', 'Orchard Rise'], ['Rounds', 'Rounds', 'Weir Terrace']],
}
