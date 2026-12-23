// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const m = await api('/public/menu')
    const t = (n) => m.treatments.find((x) => x.name === n).id
    let date = m.today
    for (let i = 1; i < 9; i++) { date = new Date(Date.parse(m.today + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10); if (new Date(date + 'T12:00:00Z').getUTCDay() !== 1) break }
    await api('/clients', 'POST', { name: 'Ines Duarte', email: 's0@example.test', phone: '555 080', notes: '6N with a gloss', patch: false })
    for (const [i, [name, what, time]] of [['Ines Duarte', 'Cut and finish', '09:00'], ['Hollis Vane', 'Blow-dry', '10:00'], ['June Park', 'Cut and finish', '11:30'], ['Ravi Sen', 'Blow-dry', '09:00']].entries()) await api('/bookings', 'POST', { treatment: t(what), date, time, name, email: `s${i}@example.test`, phone: '555 08' + i })
  },
  screens: [['Book', '/?book', 'Appointments that run on time'], ['Clients', '/', 'Day']],
}
