// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/projects', 'POST', { name: 'Harbour scarf', yarn: 'Aran, teal', needle: '5 mm', rows: 180, repeat: 8 })
    const [p] = (await api('/basket')).projects
    await api(`/projects/${p.id}/note`, 'POST', { row: 4, every: 8, words: 'Cable to the left' })
    await api(`/projects/${p.id}/count`, 'POST', { by: 100 })
    await api(`/projects/${p.id}/count`, 'POST', { by: 3 })
  },
  screens: [['Count', '/', 'Harbour scarf'], ['Projects', 'Projects🧺', 'New project'], ['Me', 'Me⚙', 'home screen']],
}
