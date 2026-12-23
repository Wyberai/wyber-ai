// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const ids = []
    for (const [templateId, area, date] of [['t1', 'Flat 3, second floor', 0], ['t2', 'Main roof', 2], ['t1', 'Flat 4, second floor', 1]]) ids.push((await api('/inspections', 'POST', { templateId, area, date: day(date) })).id)
    for (const [position, outcome, note] of [[0, 'pass'], [1, 'pass'], [2, 'fail', 'Gap behind the window reveal'], [3, 'pass']]) await api(`/inspections/${ids[0]}/answer`, 'POST', { position, outcome, note })
    await api(`/inspections/${ids[0]}/defects`, 'POST', { what: 'Insulation missing at window reveal', trade: 'Dry lining', priority: 'high' })
    await api('/diary', 'POST', { weather: 'Dry, 9°C', workers: 14, note: 'Scaffold struck on the east face. Delivery of boards arrived short by two packs.' })
  },
  screens: [['Inspections', '/', 'Main roof'], ['Defects', 'Defects', 'window reveal'], ['Site diary', 'Site diary', 'Scaffold']],
}
