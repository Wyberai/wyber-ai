// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/campaigns')
    const closes = new Date(Date.parse(today + 'T12:00:00Z') + 60 * 864e5).toISOString().slice(0, 10)
    const c = await api('/campaigns', 'POST', { title: 'A crossing outside Weaver Street school', ask: 'Children cross a busy road twice a day. We ask for a signalled crossing before the autumn term.', to_whom: 'the county highways committee', goal: 40, closes })
    await api(`/campaigns/${c.id}/move`, 'POST', { to: 'open' })
    for (let i = 0; i < 8; i++) await api('/public/campaigns/' + c.slug, 'POST', { name: `Resident ${i + 1}`, email: `r${i}@example.test`, area: i % 3 ? 'Weaver Street' : 'Mill Road', comment: i === 2 ? 'My daughter walks this way.' : '', public: true, updates: true, consent: true })
    for (const m of await api('/outbox')) await api('/public/confirm/' + m.body.match(/confirm=([\w-]+)/)?.[1], 'POST', {}).catch(() => {})
  },
  screens: [['Campaigns', '/', 'crossing'], ['Public', '/?campaigns', 'crossing']],
}
