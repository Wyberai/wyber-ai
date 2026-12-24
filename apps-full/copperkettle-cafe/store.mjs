// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    let date = new Date(Date.now() + 86400000)
    if (date.getDay() === 1) date = new Date(date.getTime() + 86400000)
    for (const [name, party, time] of [['Iris', 2, '09:00'], ['The Calloways', 4, '09:30']]) await api('/public/bookings', 'POST', { date: date.toISOString().slice(0, 10), time, party, name, email: 'g@example.test', window: party === 2 })
    await api('/walkins', 'POST', { table: 6, party: 3 }).catch(() => {})
  },
  screens: [['Site', '/', 'bread runs out'], ['Floor', '/?admin', 'Table 9'], ['Kitchen', 'Kitchen', 'Loaves baked']],
}
