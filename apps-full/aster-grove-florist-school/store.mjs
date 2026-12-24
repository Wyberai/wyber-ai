// Sample activity and screens for the store pictures. Students are made up.
export default {
  async demo(api) {
    const d = await api('/studio')
    const x = new Date(d.today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 4)
    const later = new Date(x); later.setUTCDate(later.getUTCDate() + 9)
    await api('/classes', 'POST', { course: 'Hand tied bouquet', date: x.toISOString().slice(0, 10), time: '18:30', flowers: 'Ranunculus and tulips' })
    await api('/classes', 'POST', { course: 'Six week basics', date: later.toISOString().slice(0, 10), time: '10:00', flowers: 'Seasonal mix' })
    const s = await api('/public/school')
    for (const [i, name] of ['Poppy Reed', 'Tom Adeyemi', 'Lin Zhao'].entries()) await api('/public/places', 'POST', { class: s.classes[0].id, name, email: `a${i}@example.test`, phone: '07000 000000' })
  },
  screens: [['Site', '/', 'stand up'], ['Classes', '/?admin', 'Hand tied bouquet'], ['Flower order', 'Flower order', '72 stems']],
}
