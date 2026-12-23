// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [customer, title, stockId, qty, due, steps] of [['Bloom Florist', 'Spring postcards', 's1', 2000, 6, 0], ['Harbour Rowing Club', 'Regatta programmes', 's2', 1200, 4, 2], ['Oak & Ash', 'Business cards', 's1', 500, 8, 1], ['Town Library', 'Reading week posters', 's3', 800, 5, 4]]) {
      const { number } = await api('/jobs', 'POST', { customer, email: 'orders@example.test', title, stockId, qty, perSheet: 4, due: day(due) })
      if (!steps) continue
      await api(`/jobs/${number}/proof`, 'POST', { link: 'https://example.test/proof.pdf' })
      const j = await api('/jobs/' + number)
      await api('/public/proof/' + j.token, 'POST', { approve: true, proof: 1 })
      await api(`/jobs/${number}/schedule`, 'POST', { date: day(1) })
      for (let i = 1; i < steps; i++) await api(`/jobs/${number}/advance`, 'POST', {})
    }
  },
  screens: [['Shop floor', '/', 'Spring postcards'], ['Press', 'Press', 'Press schedule'], ['Paper', 'Paper', 'silk card']],
}
