// Sample activity and screens for the store pictures. Schools are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/company')
    const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 20); if (x.getUTCDay() === 0) x.setUTCDate(x.getUTCDate() + 1)
    const r = await api('/public/visits', 'POST', { date: x.toISOString().slice(0, 10), show: 'Solar system tour', classes: 'Year 3, 28\nYear 4, 30', miles: 12, width: 12, length: 18, height: 5, school: 'Elm Park Primary', name: 'Mrs Cole', postcode: 'AB1 2CD', phone: '07000 000000', email: 'o@example.test' })
    await api(`/public/visit/${r.token}`, 'POST', { what: 'confirm' })
    await api(`/public/visit/${r.token}`, 'POST', { what: 'ask', question: 'Can you hear anything in space?' })
  },
  screens: [['Site', '/', 'your school hall'], ['Visits', '/?admin', 'Elm Park Primary'], ['Unanswered', 'Unanswered', 'hear anything in space']],
}
