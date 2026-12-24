// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/customers', 'POST', { email: 'ops@acme.test', company: 'Acme', monthly: 49000 })
    await api('/customers', 'POST', { email: 'it@globex.test', company: 'Globex', monthly: 19000 })
    const people = ['ops@acme.test', 'it@globex.test', 'sam@example.test', 'jo@example.test', 'mo@example.test']
    for (const [title, stage, from, n, effort] of [['Export to spreadsheet', 'planned', 0, 5, 2], ['Single sign-on', 'building', 0, 2, 5], ['Dark mode', 'released', 1, 4, 2], ['Offline mobile app', 'under review', 2, 3, 8], ['Bulk edit', 'under review', 1, 3, 3]]) {
      const { id } = await api('/ideas', 'POST', { title, detail: 'Asked for in support conversations.' })
      for (const email of people.slice(from, from + n)) await api(`/ideas/${id}/vote`, 'POST', { email })
      await api('/ideas/' + id, 'PATCH', { stage, effort, public: true })
    }
  },
  screens: [['Demand', '/', 'Export to spreadsheet'], ['Roadmap', 'Roadmap', 'Single sign-on'], ['Public board', '/?board', 'Shipped']],
}
