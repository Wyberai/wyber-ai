// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, role] of [['Maya', 'Server'], ['Diego', 'Bartender'], ['Arun', 'Kitchen'], ['Lou', 'Runner']]) await api('/team', 'POST', { name, role })
    const { today, staff } = await api('/pools')
    const { id } = await api('/pools', 'POST', { date: today, label: 'Dinner' })
    for (const [i, s] of staff.entries()) await api(`/pools/${id}/hours`, 'POST', { staffId: s.id, hours: [5, 6.5, 6, 4][i] })
    await api(`/pools/${id}/count`, 'POST', { cash: 14350, card: 28710 })
  },
  screens: [['Pools', '/', 'Dinner'], ['Team', 'Team', 'Maya']],
}
