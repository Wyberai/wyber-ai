// Sample activity and screens for the store pictures. People are made up.
export default {
  async demo(api) {
    await api('/carers', 'POST', { name: 'Carer A', checked: '2035-01-01' })
    for (const [i, person, contact, need] of [[0, 'Mrs Ivy Bell', 'Dan Bell', 'Morning help'], [1, 'Mr Sam Orton', 'Lea Orton', 'Meal visit']]) await api('/public/clients', 'POST', { person, contact, need, home: `${i + 2} Birch Walk`, phone: '07000 000000', email: `f${i}@example.test` })
    const d = await api('/rota')
    const c = d.clients.find((x) => x.person === 'Mrs Ivy Bell')
    await api(`/clients/${c.id}`, 'POST', { what: 'start', care: 'Likes tea first. Walks with a frame.' })
    await api(`/clients/${c.id}`, 'POST', { what: 'add', carer: d.carers[0].id })
    await api(`/clients/${c.id}`, 'POST', { what: 'roster', carer: d.carers[0].id, kind: 'Morning help', date: d.today, time: '09:00', minutes: 45 })
  },
  screens: [['Site', '/', 'face at the door'], ['Today', '/?admin', 'Ivy Bell'], ['People', 'People', 'Sam Orton']],
}
