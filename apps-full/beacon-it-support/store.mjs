// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, plan, title] of [[0, 'Larch Studio', 'Small office', 'Printer offline again'], [1, 'N. Abbott', 'Home', 'Laptop will not charge']]) await api('/public/tickets', 'POST', { name, plan, title, detail: 'Started this morning.', phone: '07000 000000', email: `x${i}@example.test` })
    const d = await api('/desk')
    await api(`/tickets/${d.tickets[0].id}`, 'POST', { what: 'reply', body: 'Is the light on the printer flashing?' })
  },
  screens: [['Site', '/', 'fixes the printer'], ['Queue', '/?admin', 'Printer offline again']],
}
