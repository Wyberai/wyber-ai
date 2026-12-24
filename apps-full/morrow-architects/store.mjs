// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, client, address, want] of [[0, 'A. Penrose', '14 Lantern Row', 'A kitchen that gets the morning sun.'], [1, 'B. Okonjo', '3 Mill Bank', 'A room in the loft for two children.']]) {
      const s = await api('/public/studio')
      await api('/public/projects', 'POST', { client, address, want, stage: 'Ideas', budget: 6000000, chat: s.chats[0].date, time: s.chats[0].time, email: `a${i}@example.test` })
    }
    const p = (await api('/office')).projects[0]
    await api(`/projects/${p.id}`, 'POST', { what: 'fee', name: 'Feasibility', amount: 45000 })
    const f = (await api('/office')).projects.find((x) => x.id === p.id).fees[0]
    await api(`/projects/${p.id}`, 'POST', { what: 'done', fee: f.id })
  },
  screens: [['Site', '/', 'bring the light in'], ['Projects', '/?admin', 'Lantern Row'], ['Fees', 'Fees', 'Feasibility']],
}
