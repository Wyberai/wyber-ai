// Sample activity and screens for the store pictures. Riders are made up.
export default {
  async demo(api) {
    const s = await api('/public/shop')
    for (const [i, name, bike, kind] of [[1, 'F. Lind', 'Green tourer', 'Road'], [2, 'A. Barzani', 'Red step-through', 'City'], [6, 'M. Obi', 'Black cargo e-bike', 'Electric']]) await api('/public/jobs', 'POST', { service: s.services[i].id, date: s.services[i].days[0], bike, kind, fault: 'Squeals downhill.', name, phone: '07000 000000', email: `r${i}@example.test` })
  },
  screens: [['Site', '/', 'answers the phone'], ['Bench', '/?admin', 'Green tourer'], ['Prices', 'Prices', 'Drivetrain swap']],
}
