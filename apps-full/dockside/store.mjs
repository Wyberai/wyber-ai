// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/harbour')
    const plus = (n) => new Date(Date.parse(today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const [boat, lengthCm, from, to, arrived] of [['Osprey', 950, 0, 3, true], ['Blue Heron', 1150, 0, 5, true], ['Kittiwake', 720, 0, 1, false], ['Northern Light', 1700, 2, 6, false]]) {
      const { id } = await api('/stays', 'POST', { boat, lengthCm, arrive: plus(from), depart: plus(to), skipper: 'Skipper', email: 'skipper@example.test' })
      if (arrived) await api(`/stays/${id}/arrive`, 'POST', {})
    }
  },
  screens: [['Harbour', '/', 'Blue Heron'], ['Visitor booking', '/?reserve', 'Reserve a berth']],
}
