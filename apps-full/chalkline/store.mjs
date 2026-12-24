// Sample activity and screens for the store pictures.
const screens = [['Register', '/', 'Under 12s'], ['Squad', 'Squad👟', 'Add a player'], ['Family', '/', 'Cannot make it']]
export default {
  async demo(api) {
    await api('/teams', 'POST', { name: 'Under 12s' })
    const [t] = (await api('/club')).teams
    for (const name of ['Amara', 'Ben', 'Caleb', 'Dina']) await api('/players', 'POST', { team: t.id, name, contact: 'Parent on file', medical: name === 'Ben' ? 'Inhaler in bag' : '' })
    const d = await api('/club')
    const { id } = await api('/sessions_', 'POST', { team: t.id, date: d.today, what: 'Training' })
    for (const p of d.players.slice(0, 3)) await api(`/register/${id}`, 'POST', { player: p.id, state: 'present' })
    screens[2][1] = `/?player=${d.players[0].token}`
  },
  screens,
}
