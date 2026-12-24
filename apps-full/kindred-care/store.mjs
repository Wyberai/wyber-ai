// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, address] of [['Mrs Alder', '4 Orchard Close'], ['Mr Dunn', '18 Station Road'], ['Ms Farah', 'Flat 2, The Mews']]) await api('/clients', 'POST', { name, address, tasks: ['Medication prompt', 'Breakfast', 'Check the heating'] })
    await api('/carers', 'POST', { name: 'Joy Mendes' }); await api('/carers', 'POST', { name: 'Ravi Shah' })
    const d = await api('/rota')
    for (const [i, start] of ['08:00', '12:30', '18:00'].entries()) await api('/visits', 'POST', { client: d.clients[i].id, carer: d.carers[i % 2].id, date: d.today, start, length: 45 })
    const first = (await api('/rota')).visits[0]
    const token = d.carers.find((c) => c.id === first.carer).token
    await api(`/public/carer/${token}`, 'POST', { id: first.id, action: 'checkin' })
    await api(`/public/carer/${token}`, 'POST', { id: first.id, action: 'close', tasks: [{ done: true }, { done: true }, { done: false, why: 'Already warm' }], note: 'In good spirits, ate well.', concern: 'Running low on milk and bread' })
  },
  screens: [['Rota', '/', 'Mrs Alder'], ['People', 'People', 'Ravi Shah']],
}
