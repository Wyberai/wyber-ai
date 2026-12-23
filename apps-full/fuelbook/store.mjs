// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/cars', 'POST', { name: 'The hatchback', reg: 'ab12 cde' })
    const [car] = (await api('/garage')).cars
    const day = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10)
    for (const [back, odometer, ml, cost] of [[42, 61200, 38000, 6100], [30, 61810, 36500, 5900], [17, 62390, 34100, 5640], [3, 63040, 39800, 6450]]) await api('/fills', 'POST', { car: car.id, date: day(back), odometer, ml, cost })
    await api('/costs', 'POST', { car: car.id, what: 'Two front tyres', amount: 14500 })
    await api('/renewals', 'POST', { car: car.id, what: 'Insurance', due: day(-20) })
  },
  screens: [['Fill', '/', 'Log a fill'], ['Real cost', 'Real cost📊', 'Litres per 100 km'], ['Costs', 'Costs🔧', 'Remind me']],
}
