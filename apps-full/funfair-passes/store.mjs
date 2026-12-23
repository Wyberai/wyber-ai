// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/passes')
    for (const [i, name] of ['The Okafors', 'Sam Bright', 'Year 6 outing'].entries()) await api('/public/buy', 'POST', { name, email: `f${i}@example.test`, date: d.today, passes: { [d.kinds[i].id]: 2 + i * 2 } })
    const g = await api('/gate')
    await api(`/orders/${g.orders[0].id}/paid`, 'POST', {})
  },
  screens: [['Tickets', '/?passes', 'Skip the ticket window'], ['Window', '/', 'Gate']],
}
