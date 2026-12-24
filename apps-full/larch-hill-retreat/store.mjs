// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    const { retreats } = await api('/public/house')
    for (const [i, name, room, diet] of [[0, 'Anna Lindqvist', 'single', 'No dairy'], [1, 'Theo Mbeki', 'shared', '']]) await api('/public/guests', 'POST', { retreat: retreats[0].id, name, room, diet, phone: '07000 000000', email: `r${i}@example.test` })
    await api('/public/vouchers', 'POST', { amount: 10000, name: 'Ola Hart', forname: 'Sam', email: 'g@example.test' })
  },
  screens: [['Site', '/', 'nothing urgent'], ['Weekends', '/?admin', 'Writers weekend'], ['Vouchers', 'Vouchers', 'Ola Hart']],
}
