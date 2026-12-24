// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [name, trade, rate] of [['Rosa Kim', 'Camera', 52000], ['Theo Marsh', 'Sound', 44000], ['Lina Haddad', 'Gaffer', 48000], ['Sam Okoye', 'Camera', 48000]]) await api('/crew', 'POST', { name, trade, rate, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    const crew = await api('/crew')
    const by = (n) => crew.find((c) => c.name.startsWith(n)).id
    for (const [title, client, location, d, days, names] of [['Orchard Foods commercial', 'Orchard Foods', 'Studio 4, Dock Road', 6, 2, ['Rosa', 'Theo']], ['Charity gala film', 'Riverside Trust', 'Guildhall', 13, 1, ['Lina']], ['Product launch stream', 'Notely', 'The Foundry', 20, 1, []]]) {
      const { id } = await api('/jobs', 'POST', { title, client, location, start: later(d), days, callTime: '07:30', budget: 300000 })
      for (const trade of ['Camera', 'Sound', 'Gaffer']) await api(`/jobs/${id}/roles`, 'POST', { trade, rate: 45000 })
      const { items } = await api('/jobs/' + id)
      for (const n of names) {
        const role = items.find((r) => r.trade === { Rosa: 'Camera', Theo: 'Sound', Lina: 'Gaffer' }[n])
        await api(`/roles/${role.id}/pencil`, 'POST', { crewId: by(n) })
        const after = (await api('/jobs/' + id)).items.find((r) => r.id === role.id)
        await api('/holds/' + after.holds[0].id, 'POST', { state: 'confirmed' })
      }
    }
  },
  screens: [['Jobs', '/', 'Orchard Foods'], ['Crew', 'Crew', 'Rosa Kim']],
}
