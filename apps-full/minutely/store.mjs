// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const name of ['Priya Nair', 'Sam Okoro', 'Jo Lindqvist']) await api('/team', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    const { people, today } = await api('/board')
    const plus = (n) => new Date(Date.parse(today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    const { id } = await api('/meetings', 'POST', { title: 'Monday operations', series: 'Operations', date: today })
    await api(`/meetings/${id}/agenda`, 'POST', { topic: 'Supplier delays', minutes: 15 })
    await api(`/meetings/${id}/agenda`, 'POST', { topic: 'Holiday rota', minutes: 10 })
    for (const [i, what] of ['Call the packaging supplier', 'Publish the holiday rota', 'Order new labels', 'Review the returns process'].entries()) await api(`/meetings/${id}/actions`, 'POST', { what, owner: people[i % 3].id, due: plus(i + 1) })
    const b = await api('/board')
    await api(`/actions/${b.open[0].n}/stage`, 'POST', { stage: 'accepted' })
    await api(`/actions/${b.open[0].n}/stage`, 'POST', { stage: 'done' })
  },
  screens: [['Meetings', '/', 'Monday operations'], ['Actions', 'Actions', 'holiday rota'], ['Team', 'Team', 'Priya Nair']],
}
