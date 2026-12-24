// Sample activity and screens for the store pictures. Patients are made up.
export default {
  async demo(api) {
    const p = await api('/public/practice')
    let date = new Date(Date.now() + 86400000)
    while ([0, 6].includes(date.getDay())) date = new Date(date.getTime() + 86400000)
    const d = date.toISOString().slice(0, 10)
    await api('/public/visits', 'POST', { treatment: p.treatments[0].id, date: d, time: '09:00', name: 'Jo Fenwick', email: 'jo@example.test', worry: 'The drill sound. I have not been in years.', signals: [p.signals[0], p.signals[3]] })
    await api('/public/visits', 'POST', { treatment: p.treatments[1].id, date: d, time: '10:00', name: 'Sam Okoro', email: 'sam.o@example.test', signals: [] })
  },
  screens: [['Site', '/', 'nervous teeth'], ['Confirm', '/?admin', 'Diary'], ['Waiting', 'To confirm', 'Jo Fenwick']],
}
