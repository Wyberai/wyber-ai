// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [funder, title, ask, deadline, stage] of [['Wharfside Foundation', 'After-school club', 2400000, 12, 'writing'], ['County Arts Fund', 'Summer mural', 650000, 30, ''], ['Hartley Trust', 'Food pantry', 1800000, 45, 'submitted']]) {
      const { id } = await api('/grants', 'POST', { funder, title, ask, deadline: later(deadline) })
      if (!stage) continue
      await api(`/grants/${id}/sections`, 'POST', { question: 'Who are you?', limitWords: 80 })
      const [s] = (await api('/grants/' + id)).sections
      await api('/sections/' + s.id, 'PATCH', { answer: 'We are a neighbourhood charity running after-school and food programmes along the river.', ready: true, version: 0 })
      if (stage === 'submitted') { await api(`/grants/${id}/stage`, 'POST', { stage: 'submitted' }); await api(`/grants/${id}/stage`, 'POST', { stage: 'awarded', ends: later(300) }) }
    }
  },
  screens: [['Deadlines', '/', 'Wharfside'], ['Overview', 'Overview', 'Reports due'], ['Standard answers', 'Standard answers', 'Who we are']],
}
