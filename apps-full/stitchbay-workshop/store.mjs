// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const next = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)
    for (const [i, name] of ['Delphine Roux', 'Arun Nair', 'Maya Lindqvist'].entries()) {
      const { token } = await api('/public/join', 'POST', { name, email: `s${i}@example.test` })
      const bench = await api('/bench')
      await api(`/members/${bench.members.find((m) => m.name === name).id}/pass`, 'POST', { sessions: 10 })
      const d = await api('/public/benches?date=' + next)
      await api('/public/me/' + token, 'POST', { action: 'book', machine: d.machines.filter((m) => m.kind === 'Domestic')[i % 2].id, date: next, session: ['morning', 'afternoon', 'evening'][i] })
    }
  },
  screens: [['Benches', '/?benches', 'Sewing machines by the session'], ['Studio', '/', 'Big Red'], ['Members', 'Members', 'Delphine Roux']],
}
