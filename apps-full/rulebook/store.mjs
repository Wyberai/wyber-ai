// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, team] of [['Ana Ruiz', 'Care'], ['Ben Okafor', 'Care'], ['Cleo Hart', 'Kitchen']]) await api('/team', 'POST', { name, team, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    const make = async (title, team, publish) => { const { id } = await api('/policies', 'POST', { title, team, months: 12, body: `1. Purpose\nWhat this covers and why.\n\n2. What you must do\nFollow the steps and report anything unusual.` }); if (publish) { await api(`/policies/${id}/submit`, 'POST', {}); await api(`/policies/${id}/publish`, 'POST', { change: 'First version' }) } return id }
    await make('Safeguarding', '', true); await make('Manual handling', 'Care', true); await make('Food hygiene', 'Kitchen', true); await make('Lone working', '', false); await make('Data protection', '', true)
    const { people, policies } = await api('/library')
    await api(`/public/me/${people[0].token}`, 'POST', { policy: policies.find((p) => p.title === 'Safeguarding').id, version: 1, typed: 'Ana Ruiz' })
  },
  screens: [['Policies', '/', 'Safeguarding'], ['People', 'People', 'Cleo Hart']],
}
