// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, name, programme, story] of [[0, 'Dana Whit', 'Sleep programme', 'I lie awake going over the day.'], [1, 'Chris Oyelaran', 'Public speaking', 'Presentations make my voice shake.']]) {
      const s = await api('/public/practice')
      await api('/public/clients', 'POST', { name, programme, story, date: s.slots[0].date, time: s.slots[0].time, phone: '07000 000000', email: `y${i}@example.test` })
    }
  },
  screens: [['Site', '/', 'habit at a time'], ['Clients', '/?admin', 'Dana Whit']],
}
