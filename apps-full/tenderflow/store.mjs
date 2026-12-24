// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const scores = (n) => Object.fromEntries(['We know this buyer', 'We can deliver it well', 'The price can work', 'We have time to write it', 'We can show evidence'].map((c) => [c, n]))
    const make = async (title, buyer, days, value, n) => { const { id } = await api('/bids', 'POST', { title, buyer, deadline: later(days), value }); if (n) { await api(`/bids/${id}/score`, 'POST', { scores: scores(n) }); await api(`/bids/${id}/decide`, 'POST', { go: true, reason: 'Strategic' }) } return id }
    const a = await make('Grounds maintenance, three parks', 'Westmere Council', 4, 18000000, 4)
    for (const [question, limit, weight] of [['How will you keep paths safe in winter?', 300, 30], ['Describe your approach to biodiversity.', 400, 20], ['Who will manage the contract?', 200, 10]]) await api(`/bids/${a}/questions`, 'POST', { question, limit, weight })
    const { items } = await api('/bids/' + a)
    await api('/questions/' + items[0].id, 'POST', { answer: 'Gritting starts before six on any forecast below two degrees.' })
    await api('/questions/' + items[0].id, 'POST', { approve: true })
    await api(`/bids/${a}/lines`, 'POST', { item: 'Annual maintenance', qty: 3, cost: 4600000, price: 5800000 })
    await make('School catering', 'Oakfield Trust', 21, 42000000, 3)
    const w = await make('Office cleaning', 'Harbour Ports', 12, 9000000, 4)
    await api(`/bids/${w}/questions`, 'POST', { question: 'Describe your checks.', limit: 100, weight: 100 })
    const q = (await api('/bids/' + w)).items[0]
    await api('/questions/' + q.id, 'POST', { answer: 'Weekly audits with the site manager.', approve: true })
    await api(`/bids/${w}/lines`, 'POST', { item: 'Cleaning', qty: 1, cost: 6800000, price: 8600000 })
    await api(`/bids/${w}/submit`, 'POST', {})
    await api(`/bids/${w}/outcome`, 'POST', { outcome: 'won', reason: 'Best quality score.' })
    await api('/library', 'POST', { title: 'Health and safety', answer: 'Every site has a named lead and a written risk assessment.' })
  },
  screens: [['Bids', '/', 'Grounds maintenance'], ['Answer library', 'Answer library', 'Health and safety']],
}
