// Sample activity and screens for the store pictures. Members are made up.
export default {
  async demo(api) {
    const tokens = []
    for (const [i, name] of ['M. Solberg', 'T. Achebe', 'R. Quinn'].entries()) tokens.push((await api('/public/members', 'POST', { name, email: `y${i}@example.test`, note: i ? '' : 'Sore wrist' })).token)
    const m = (await api('/studio')).members
    await api(`/members/${m[0].id}/card`, 'POST', {})
    const first = (await api('/public/member/' + tokens[0])).classes[0]
    for (const t of tokens) await api('/public/member/' + t, 'POST', { what: 'save', class: first.class, date: first.date })
  },
  screens: [['Site', '/', 'above the bookshop'], ['Classes', '/?admin', '3 of 12'], ['Members', 'Members', 'T. Achebe']],
}
