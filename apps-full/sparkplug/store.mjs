// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/day')
    const jobs = [['KX19 PLD', 'Golf 1.5', 'Brakes grinding', 9, 2], ['LM66 RTV', 'Transit', 'Service', 8, 3], ['BD21 QWE', 'Yaris', 'Clutch slipping', 11, 3], ['PO14 ZZT', 'Focus', 'Warning light', 14, 2]]
    for (const [i, [reg, vehicle, problem, hour, hours]] of jobs.entries()) {
      const { number } = await api('/jobs', 'POST', { reg, vehicle, problem, hour, hours, date: today, owner: 'Customer', email: 'c@example.test' })
      if (i < 2) { await api(`/jobs/${number}/stage`, 'POST', { stage: 'on ramp', miles: 42000 }); await api(`/jobs/${number}/lines`, 'POST', { what: 'Front pads and discs', parts: 11000, minutes: 90, agreed: i === 0 }) }
    }
  },
  screens: [['Bays', '/', 'KX19 PLD'], ['Booking', '/?book', 'Book it in']],
}
