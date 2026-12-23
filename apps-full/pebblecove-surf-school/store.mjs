// Sample activity and screens for the store pictures. Surfers are made up.
export default {
  async demo(api) {
    const on = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    for (const [d, time] of [[2, '09:30'], [3, '10:15'], [4, '11:00']]) await api('/tides', 'POST', { date: on(d), time, coaches: 3 })
    const b = await api('/public/bay')
    await api('/public/bookings', 'POST', { tide: b.tides[0].id, lesson: b.lessons[1].id, name: 'S. Haugland', phone: '07000 000000', email: 's@example.test', swim: true, surfers: [{ name: 'Ingrid', age: 41, size: 'M' }, { name: 'Per', age: 9, size: 'XS', medical: 'Asthma, inhaler' }] })
  },
  screens: [['Site', '/', 'first morning'], ['Beach', '/?admin', '2 surfer'], ['Tides', 'Tides', 'coaches']],
}
