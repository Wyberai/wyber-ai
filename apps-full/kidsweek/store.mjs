// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const o = await api('/office')
    const mon = (() => { let d = new Date(o.today + 'T12:00:00Z'); do d = new Date(d.getTime() + 864e5); while (d.getUTCDay() !== 1); return d.toISOString().slice(0, 10) })()
    await api('/camps', 'POST', { name: 'Forest Makers', about: 'Dens, fire safety, whittling.', starts: o.today, days: 10, min_age: 6, max_age: 11, places: 8, day_price: 3500 })
    await api('/camps', 'POST', { name: 'Kitchen Scientists', about: 'Cook it, then ask why it worked.', starts: mon, days: 5, min_age: 7, max_age: 12, places: 12, day_price: 4000 })
    const c = await api('/public/camps')
    for (const [i, [parent, kid]] of [['Dana Cole', 'Milo'], ['Ravi Shah', 'Anya'], ['Kate Byrne', 'Fern']].entries()) { const { token } = await api('/public/register', 'POST', { parent, email: `p${i}@example.test`, phone: '555 03' + i }); const f = await api('/public/family/' + token, 'POST', { action: 'child', name: kid, born: '2018-05-01', medical: i === 1 ? 'Nut allergy, has pen' : 'none', collectors: parent, photos: true }); const camp = c.camps.find((x) => x.name === 'Forest Makers'); await api('/public/family/' + token, 'POST', { action: 'book', camp: camp.id, child: f.children[0].id, dates: camp.perDay.filter((d) => d.date > o.today).slice(0, 3).map((d) => d.date) }) }
  },
  screens: [['Camps', '/?camps', 'Forest Makers'], ['Register', '/', 'Milo']],
}
