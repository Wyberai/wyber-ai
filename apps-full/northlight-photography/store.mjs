// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    const s = await api('/public/studio')
    const on = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    for (const [i, name, n] of [[0, 'The Nwosu family', 9], [3, 'Kettle and Co', 16], [2, 'B. Lindqvist', 4]]) await api('/public/shoots', 'POST', { session: s.sessions[i].id, date: on(n), half: 'Morning', name, place: 'At theirs', email: `c${i}@example.test` })
  },
  screens: [['Site', '/', 'saying cheese'], ['Shoots', '/?admin', 'Nwosu'], ['Rates', 'Rates', 'Small wedding']],
}
