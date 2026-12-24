// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/payers', 'POST', { name: 'Harbour Events', rate: 1500, days: 14 })
    await api('/payers', 'POST', { name: 'Night Bikes', rate: 1250, days: 7 })
    const [a, b] = (await api('/overview')).payers
    const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
    for (const [p, n, minutes, tips] of [[a, 1, 360, 2200], [b, 2, 240, 900], [a, 5, 480, 3500]]) await api('/shifts', 'POST', { payer: p.id, date: ago(n), minutes, tips, costs: 450 })
  },
  screens: [['Shifts', '/', 'Owed to you'], ['Totals', 'Totals📊', 'Set aside'], ['Payers', 'Payers🤝', 'Add a payer']],
}
