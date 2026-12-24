// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/pets', 'POST', { name: 'Biscuit', kind: 'Dog', food: 'One scoop, no table scraps', vet: 'Hill Vets 01234 000000' })
    let d = await api('/home')
    const p = d.pets[0]
    await api(`/routine/${p.today[0].id}/tick`, 'POST', {})
    await api(`/pets/${p.id}/dues`, 'POST', { label: 'Flea treatment', due: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10), every: 30 })
    await api(`/pets/${p.id}/notes`, 'POST', { note: 'Bright and eating well', kg: 12.4 })
  },
  screens: [['Today', '/', 'Biscuit'], ['Health', 'Health💊', 'Coming due'], ['Pets', 'Pets🐶', 'Add a pet']],
}
