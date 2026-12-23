// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const name of ['Hana Sato', 'Marco Bell', 'Ida Kruse']) await api('/members', 'POST', { name })
    const members = await api('/members')
    const { today } = await api('/firings')
    const { number } = await api('/firings', 'POST', { programmeId: 'glaze', date: today })
    for (const [i, what] of ['Tall vase', 'Set of mugs', 'Fruit bowl', 'Teapot'].entries()) await api(`/firings/${number}/pieces`, 'POST', { memberId: members[i % 3].id, what, shelf: i % 2 + 1, units: 3 })
    await api(`/firings/${number}/start`, 'POST', {})
    await api(`/firings/${number}/reading`, 'POST', { temp: 24 })
    const b = await api('/firings', 'POST', { programmeId: 'bisque', date: today })
    await api(`/firings/${b.number}/pieces`, 'POST', { memberId: members[2].id, what: 'Planter', shelf: 1, units: 6 })
  },
  screens: [['Kiln', '/', 'Glaze cone 6'], ['Programmes', 'Programmes', 'Bisque cone 04'], ['Members', 'Members', 'Hana Sato']],
}
