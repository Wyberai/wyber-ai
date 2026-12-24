// Sample activity and screens for the store pictures. People are made up.
export default {
  async demo(api) {
    for (const [i, name, about, fee] of [[0, 'Alex R.', 'Work has been overwhelming.', 3500], [1, 'Jordan P.', 'Since my dad died I cannot settle.', 2000]]) await api('/public/requests', 'POST', { name, about, fee, kind: 'Individual counselling', safe: 'Text first', phone: '07000 000000', email: `c${i}@example.test` })
    const d = await api('/caseload')
    await api(`/people/${d.people[0].id}`, 'POST', { what: 'take' })
    await api(`/people/${d.people[0].id}`, 'POST', { what: 'session', date: d.today, time: '17:30', how: 'Online' })
  },
  screens: [['Site', '/', 'honest fees'], ['Caseload', '/?admin', 'Jordan P.'], ['Diary', 'Diary', 'Alex R.']],
}
