// Sample activity and screens for the store pictures. Children are made up.
export default {
  async demo(api) {
    for (const [i, child, age] of [[0, 'Mina', 9], [1, 'Jonah', 8], [2, 'Pip', 5]]) await api('/public/children', 'POST', { child, age, parent: `Parent ${i + 1}`, email: `l${i}@example.test`, phone: '07000 000000', pickup: `Parent ${i + 1}`, needs: i === 1 ? 'Nut allergy' : '' })
    const d = await api('/office')
    await api(`/children/${d.groups[1].children[0].id}`, 'POST', { what: 'in' })
    await api(`/groups/${d.groups[1].id}`, 'POST', { what: 'show', show: 'The Lighthouse Keeper' })
  },
  screens: [['Site', '/', 'Every child gets a line'], ['Register', '/?admin', 'Nut allergy'], ['Show', 'Show', 'Junior drama']],
}
