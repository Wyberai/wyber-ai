// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, address, work] of [[0, 'Petra Holm', '4 Alder Walk', 'Sand and seal'], [1, 'Sam Ruiz', '27 Brook Terrace', 'Oil finish']]) await api('/public/jobs', 'POST', { name, address, work, finish: 'Hardwax', rooms: [{ name: 'Lounge', w: 4, l: 5 }], phone: '07000 000000', email: `w${i}@example.test` })
    const j = (await api('/van')).jobs[0]
    await api(`/jobs/${j.id}`, 'POST', { what: 'measure', damp: 9 })
  },
  screens: [['Site', '/', 'dust kept out'], ['Floors', '/?admin', 'Petra Holm']],
}
