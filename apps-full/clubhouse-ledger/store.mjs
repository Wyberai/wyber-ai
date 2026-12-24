// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, grade] of [['A. Sharma', 'Senior'], ['B. Jones', 'Senior'], ['C. Okoro', 'Junior'], ['D. Field', 'Social'], ['E. Novak', 'Senior']]) await api('/members', 'POST', { name, grade, email: name[0].toLowerCase() + '@example.test' })
    await api('/subs', 'POST', { season: '2027' })
    const d = await api('/club')
    await api(`/members/${d.members[0].id}/pay`, 'POST', { amount: 12000, method: 'bank' })
    await api(`/members/${d.members[1].id}/pay`, 'POST', { amount: 5000, method: 'card' })
    await api(`/members/${d.members[3].id}/tab`, 'POST', { items: [{ name: 'Pint', qty: 2 }] })
    await api('/fixtures', 'POST', { date: d.today, opponent: 'Brookfield', place: 'Home ground' })
  },
  screens: [['Accounts', '/', 'E. Novak'], ['Fixtures', 'Fixtures', 'Brookfield']],
}
