// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, name, history, medicines] of [[0, 'Lena Marsh', 'Broken sleep for three months.', 'sertraline'], [1, 'Owen Baptiste', 'Bloating after meals.', '']]) {
      const s = await api('/public/practice')
      await api('/public/clients', 'POST', { name, history, medicines, allergies: '', pregnant: false, consent: true, how: 'In person', born: '1984-02-02', date: s.slots[0].date, time: s.slots[0].time, phone: '07000 000000', email: `h${i}@example.test` })
    }
  },
  screens: [['Site', '/', 'careful advice'], ['Clients', '/?admin', 'Lena Marsh'], ['Dispensary', 'Dispensary', 'Chamomile']],
}
