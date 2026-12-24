// Sample activity and screens for the store pictures. Runners are made up.
export default {
  async demo(api) {
    const run = (await api('/hut')).runs[0]
    for (const [i, name, pace] of [[0, 'Maya Lind', 'Walk run'], [1, 'Sol Adeyinka', 'Steady']]) { const r = await api('/public/runners', 'POST', { name, pace, ice: 'A friend 07000 111111', health: '', email: `c${i}@example.test` }); await api(`/public/me/${r.token}`, 'POST', { run: run.id, pace }) }
    await api(`/runs/${run.id}`, 'POST', { what: 'lead', pace: 'Steady', role: 'back', name: 'Priti' })
  },
  screens: [['Site', '/', 'gets left behind'], ['Runs', '/?admin', 'Tuesday intervals'], ['Runners', 'Runners', 'Maya Lind']],
}
