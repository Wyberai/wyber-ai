// Sample activity and screens for the store pictures. People are made up.
export default {
  async demo(api) {
    const s = await api('/public/court')
    for (const [i, name, type, age] of [[0, 'Mrs Edna Fairley', 'One bed', 79], [1, 'Mr Raj Sen', 'Two bed', 72]]) await api('/public/people', 'POST', { name, type, age, visit: s.visits[i], guests: 2, phone: '07000 000000', email: `r${i}@example.test` })
    const d = await api('/warden')
    await api(`/people/${d.people[0].id}`, 'POST', { what: 'offer', home: 'G1' })
  },
  screens: [['Site', '/', 'your own front door'], ['Today', '/?admin', 'Set the menu'], ['People', 'People', 'Edna Fairley']],
}
