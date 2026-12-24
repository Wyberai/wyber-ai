// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const t = (await api('/office')).today
    const at = (n) => new Date(Date.parse(t + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const [name, km, n] of [['Riverside 10K', 10, 30], ['Hill Loop 5K', 5, 44]]) await api('/races', 'POST', { name, km, places: 150, date: at(n), start: '10:00', closes: at(n - 3), early: 1200, early_until: at(10), price: 1600, min_age: 15 })
    const d = await api('/public/races')
    for (const [i, name] of ['Amara Obi', 'Ben Holt', 'Cara Lowe', 'Dan Iqbal', 'Eve Marsh'].entries()) await api('/public/enter', 'POST', { race: d.races[0].id, name, email: `r${i}@example.test`, born: 1970 + i * 8, sex: i % 2 ? 'M' : 'F', club: i < 2 ? 'Vale Harriers' : '', contact: 'Sam 555 0100' })
    const o = await api('/office')
    for (const e of o.races[0].entries.slice(0, 3)) await api(`/entries/${e.id}/paid`, 'POST', {})
    await api(`/entries/${o.races[0].entries[0].id}/check`, 'POST', {})
  },
  screens: [['Races', '/?races', 'Riverside 10K'], ['Race desk', '/', 'Amara Obi']],
}
