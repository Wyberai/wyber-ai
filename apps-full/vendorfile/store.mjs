// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const ids = []
    for (const [name, category, papers] of [['Castell Cleaning', 'Facilities', true], ['BlueRack Hosting', 'IT', true], ['Ferro Print', 'Print', false], ['Sunline Catering', 'Catering', true]]) {
      const { id } = await api('/vendors', 'POST', { name, category, contact: 'Jo', email: 'jo@example.test' })
      ids.push(id)
      if (!papers) continue
      const v = await api('/vendors/' + id)
      for (const kind of ['Insurance', 'Tax certificate']) await api('/public/vendor/' + v.token, 'POST', { kind, ref: 'REF-' + ids.length, expires: later(kind === 'Insurance' && ids.length === 2 ? 20 : 300) })
      for (const d of (await api('/vendors/' + id)).docs) await api(`/docs/${d.id}/check`, 'POST', {})
      await api('/vendors/' + id, 'PATCH', { status: 'approved' })
    }
    const c = await api('/comparisons', 'POST', { title: 'Office cleaning 2027', priceWeight: 40, criteria: [{ name: 'Quality', weight: 40 }, { name: 'Flexibility', weight: 20 }], offers: [{ vendorId: ids[0], price: 1820000 }, { vendorId: ids[3], price: 1640000 }] })
    for (const [vendorId, scores] of [[ids[0], [5, 4]], [ids[3], [3, 3]]]) for (const [criterion, score] of scores.entries()) await api(`/comparisons/${c.id}/score`, 'POST', { vendorId, criterion, score })
    await api('/contracts', 'POST', { vendorId: ids[1], title: 'Web hosting', yearly: 940000, ends: later(90), notice: 60 })
    await api('/contracts', 'POST', { vendorId: ids[0], title: 'Daily cleaning', yearly: 1820000, ends: later(280), notice: 90 })
  },
  screens: [['Suppliers', '/', 'Castell Cleaning'], ['Compare', 'Compare', 'Office cleaning'], ['Contracts', 'Contracts', 'Web hosting']],
}
