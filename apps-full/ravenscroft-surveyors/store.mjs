// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, name, address, built] of [[0, 'Kit Marlow', '8 Orchard Close', 1968], [1, 'Sana Iqbal', '41 Station Road', 1901]]) await api('/public/surveys', 'POST', { name, address, built, level: 'Homebuyer', value: 340000, listing: '', phone: '07000 000000', email: `u${i}@example.test` })
    const { today } = await api('/office')
    const d = new Date(today + 'T12:00:00Z')
    do d.setUTCDate(d.getUTCDate() + 1); while ([0, 6].includes(d.getUTCDay()))
    const s = (await api('/office')).surveys[0]
    await api(`/surveys/${s.id}`, 'POST', { what: 'book', date: d.toISOString().slice(0, 10), time: '10:00' })
  },
  screens: [['Site', '/', 'before you buy it'], ['Surveys', '/?admin', '8 Orchard Close'], ['Diary', 'Diary', '10:00']],
}
