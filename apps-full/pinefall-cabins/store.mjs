// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    const d = await api('/public/cabins')
    const on = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    for (const [i, from, to, name] of [[0, 3, 6, 'R. Lamb'], [1, 5, 9, 'The Osei family'], [5, 10, 14, 'K. Brandt']]) await api('/public/stays', 'POST', { cabin: d.cabins[i].id, arrive: on(from), leave: on(to), guests: 2, name, email: `g${i}@example.test` })
  },
  screens: [['Site', '/', 'phone gives up'], ['Stays', '/?admin', 'R. Lamb'], ['Calendar', 'Calendar', 'Block out nights']],
}
