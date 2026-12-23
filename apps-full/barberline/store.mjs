// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { ahead: '30' })
    const m = await api('/public/menu')
    let date = m.today
    for (let i = 1; i <= 7; i++) { const next = new Date(Date.parse(m.today + 'T12:00:00Z') + i * 864e5); if (next.getUTCDay() >= 2 && next.getUTCDay() <= 6) { date = next.toISOString().slice(0, 10); break } }
    let n = 0
    for (const b of m.barbers) for (const s of [m.services[1], m.services[0], m.services[3]]) { const times = await api(`/public/times?barber=${b.id}&service=${s.id}&date=${date}`); const t = times[(n * 3) % Math.max(1, times.length)]; if (t) await api('/public/book', 'POST', { barber: b.id, service: s.id, date, start: t.start, name: ['Kofi', 'Lars', 'Mina', 'Omar', 'Pete', 'Quin', 'Raj', 'Sven', 'Tom'][n], email: `v${n}@example.test` }); n++ }
    const d = await api('/diary')
    const on = d.barbers.filter((b) => b.days.includes(String(new Date(d.today + 'T12:00:00Z').getUTCDay())))
    for (const [i, [name, time, service]] of [['Ulf', '09:30', 0], ['Vic', '10:15', 1], ['Wes', '11:30', 3], ['Yan', '13:00', 2], ['Zed', '14:15', 1]].entries()) if (on.length) await api('/walkins', 'POST', { name, time, barber: on[i % on.length].id, service: d.services[service].id })
  },
  screens: [['Book', '/?book', 'Cut and beard'], ['Chairs', '/', 'Theo']],
}
