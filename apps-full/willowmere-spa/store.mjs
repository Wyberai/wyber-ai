// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    const d = new Date(); d.setDate(d.getDate() + 1)
    while (![5, 6].includes(d.getDay())) d.setDate(d.getDate() + 1)
    // The diary opens on tomorrow, so book tomorrow when anyone is working.
    const t = new Date(); t.setDate(t.getDate() + 1)
    const date = (t.getDay() === 1 ? d : t).toISOString().slice(0, 10)
    const s = await api('/public/spa')
    for (const [i, name, start] of [[0, 'C. Ashby', 600], [2, 'N. Okafor', 720], [3, 'J. Sato', 840]]) await api('/public/visits', 'POST', { ritual: s.rituals[i].id, date, start, name, email: `g${i}@example.test`, health: i ? '' : 'Stiff left shoulder.' })
    await api('/vouchers', 'POST', { for: 'Mum', amount: 10000 })
  },
  screens: [['Site', '/', 'nothing to answer'], ['Diary', '/?admin', 'N. Okafor'], ['Vouchers', 'Vouchers', 'Mum']],
}
