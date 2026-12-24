// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/people', 'POST', { name: 'Priya Shah', email: 'priya@example.test', password: 'preview-only-pass' })
    const d = new Date().toLocaleDateString('en-CA')
    for (const [categoryId, merchant, amount, decide] of [['travel', 'Rail tickets', 18400, true], ['meals', 'Harbour Kitchen', 9100, false], ['software', 'Design licence', 2400, true], ['travel', 'Airport taxi', 4200, null]]) {
      const { number } = await api('/claims', 'POST', { categoryId, merchant, amount, date: d })
      if (decide) await api(`/claims/${number}/decide`, 'POST', { approve: true, reason: 'Checked' }).catch(() => {})
    }
    await api('/claims', 'POST', { categoryId: 'mileage', merchant: 'Client visit', distance: 42, date: d })
  },
  screens: [['Claims', '/', 'Rail tickets'], ['Budgets', 'Budgets', 'Spent this month'], ['Payment runs', 'Payment runs', 'bank']],
}
