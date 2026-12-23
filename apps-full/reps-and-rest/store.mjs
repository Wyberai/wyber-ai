// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/circuits', 'POST', { name: 'Ten minute core', moves: 'Dead bug\nSide plank\nHollow hold\nMountain climbers', work: 40, rest: 20, rounds: 3 })
    const d = await api('/home')
    const run = await api(`/circuits/${d.circuits[0].id}/start`, 'POST', {})
    await api(`/runs/${run.id}/finish`, 'POST', { effort: 8 })
  },
  screens: [['Train', '/', 'Starter four'], ['Build', 'Build➕', 'A new circuit'], ['Log', 'Log📈', 'Finished sessions']],
}
