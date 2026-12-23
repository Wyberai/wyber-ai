// Sample activity and screens for the store pictures.
const screens = [['Door', '/', 'Rosa'], ['Children', 'Children🧒', 'Add a child'], ['Family', '/', 'Safe in the club']]
export default {
  async demo(api) {
    for (const [name, care] of [['Rosa', ''], ['Idris', 'Nut allergy'], ['Mia', '']]) {
      const { id } = await api('/children', 'POST', { name, word: 'marigold', care })
      await api(`/children/${id}/people`, 'POST', { name: 'A parent', relation: 'Parent', phone: '' })
      await api(`/children/${id}/in`, 'POST', {})
    }
    const d = await api('/club')
    screens[2][1] = `/?family=${d.children[0].token}`
  },
  screens,
}
