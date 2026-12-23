// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [name, firm, stage, amount] of [['Helena Fischer', 'Northlight Ventures', 'committed', 25000000], ['Daniel Osei', 'Angel', 'committed', 10000000], ['Mei Lin', 'Cedar Capital', 'diligence', 30000000], ['Ravi Iyer', 'Kestrel Fund', 'meeting', 0], ['Anna Sørlie', 'Fjord Partners', 'intro', 0], ['Carlos Mendes', 'Angel', 'target', 0]]) {
      const { id } = await api('/investors', 'POST', { name, firm, email: name.split(' ')[0].toLowerCase() + '@example.test' })
      if (stage !== 'target') await api(`/investors/${id}/move`, 'POST', { stage, amount, next: 'Send the model', nextOn: later(3) })
    }
    await api('/updates', 'POST', { title: 'Monthly update', body: 'Revenue up 18%. Two pilots signed.' })
    await api('/documents', 'POST', { name: 'Pitch deck', link: 'https://example.test/deck.pdf' })
  },
  screens: [['Pipeline', '/', 'Helena Fischer'], ['Updates', 'Updates', 'Revenue up'], ['Data room', 'Data room', 'Pitch deck']],
}
