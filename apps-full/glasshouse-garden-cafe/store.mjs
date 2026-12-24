// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    await api('/picks', 'POST', { picks: 'tomatoes, basil, radishes' })
    const { today } = await api('/public/cafe')
    const x = new Date(today + 'T12:00:00Z')
    do x.setUTCDate(x.getUTCDate() + 1); while (x.getUTCDay() === 1 || x.getUTCDay() === 0)
    const date = x.toISOString().slice(0, 10)
    for (const [i, name, covers, allergies] of [[0, 'Nina Hart', 2, 'nuts'], [1, 'Joe Mensah', 4, '']]) await api('/public/tables', 'POST', { name, covers, allergies, date, sitting: 'Lunch', email: `g${i}@example.test`, phone: '07000 000000' })
  },
  screens: [['Site', '/', 'tomato vines'], ['Tables', '/?admin', 'Picked this morning']],
}
