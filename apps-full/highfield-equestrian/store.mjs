// Sample activity and screens for the store pictures. Riders are made up.
export default {
  async demo(api) {
    const { today } = await api('/tackroom')
    const add = (n) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    for (const [n, time, kind, level] of [[1, '10:00', 'First lesson', 0], [2, '14:00', 'Group hack', 1], [3, '09:30', 'Jumping clinic', 2]]) await api('/rides', 'POST', { date: add(n), time, kind, level, price: 4200, teacher: 'Robin' })
    const { rides } = await api('/public/yard')
    for (const [i, rider] of ['Ellie Novak', 'Sam Brook'].entries()) await api('/public/riders', 'POST', { ride: rides[0].id, rider, age: 30, kg: 62, level: 0, phone: '07000 000000', email: `q${i}@example.test` })
  },
  screens: [['Site', '/', 'patient teaching'], ['Diary', '/?admin', 'Ellie Novak'], ['Horses', 'Horses', 'Biscuit']],
}
