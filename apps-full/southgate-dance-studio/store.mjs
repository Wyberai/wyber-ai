// Sample activity and screens for the store pictures. Dancers are made up.
export default {
  async demo(api) {
    const tokens = []
    for (const [i, name] of ['V. Moreau', 'D. Kaur', 'S. Brandt'].entries()) tokens.push((await api('/public/dancers', 'POST', { name, email: `z${i}@example.test` })).token)
    const first = (await api('/public/dancer/' + tokens[0])).classes.find((c) => c.partnered)
    for (const [i, t] of tokens.entries()) await api('/public/dancer/' + t, 'POST', { what: 'book', class: first.class, date: first.date, role: ['Lead', 'Follow', 'Either'][i] })
  },
  screens: [['Site', '/', 'Two left feet welcome'], ['Door', '/?admin', 'V. Moreau'], ['Dancers', 'Dancers', 'D. Kaur']],
}
