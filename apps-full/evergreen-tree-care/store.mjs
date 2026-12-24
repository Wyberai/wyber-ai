// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, address, work] of [[0, 'R. Nwosu', '21 Alder Close', 'Crown reduction'], [1, 'C. Dupont', '5 Quarry Road', 'Stump grinding']]) await api('/public/jobs', 'POST', { name, address, work, about: 'Overhanging the garage.', phone: '07000 000000', email: `t${i}@example.test` })
    const d = await api('/yard')
    const post = (body) => api(`/jobs/${d.jobs[0].id}`, 'POST', body)
    await post({ what: 'survey', date: d.today })
    await post({ what: 'quote', scope: 'Reduce the oak crown by a quarter.', price: 68000, protected: true })
    await post({ what: 'permit', permit: 'applied', permitref: 'TPO/27/104' })
  },
  screens: [['Site', '/', 'Climb, cut, clear'], ['Jobs', '/?admin', 'Alder Close'], ['Diary', 'Diary', 'Nothing booked']],
}
