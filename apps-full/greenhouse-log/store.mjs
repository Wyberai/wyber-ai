// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const ago = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA')
    const sow = (crop, seeds, days, bench = 'Heated bench') => api('/batches', 'POST', { crop, seeds, bench, date: ago(days) })
    const a = await sow('tomato', 144, 25), b = await sow('basil', 208, 12)
    await sow('lettuce', 208, 3); const d = await sow('lupin', 80, 100, 'Cold frame')
    await api(`/batches/${a.number}/germinate`, 'POST', { up: 131 })
    await api(`/batches/${b.number}/germinate`, 'POST', { up: 160 })
    await api(`/batches/${d.number}/germinate`, 'POST', { up: 60 })
    await api(`/batches/${d.number}/pot`, 'POST', { plants: 56, trays: 8, bench: 'Tunnel' })
    await api(`/batches/${d.number}/ready`, 'POST', {})
  },
  screens: [['Glasshouse', '/', 'Tomato'], ['Plan', 'Plan', 'Expected'], ['Availability', '/?available', 'Lupin']],
}
