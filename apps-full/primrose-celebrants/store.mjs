// Sample activity and screens for the store pictures. Couples are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/celebrant')
    const add = (n) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    for (const [i, names, kind] of [[0, 'Rosa and Idris', 'Wedding ceremony'], [1, 'The Lowe family', 'Naming day']]) await api('/public/ceremonies', 'POST', { names, kind, date: add(60 + i * 30), place: 'The old orchard', phone: '07000 000000', email: `y${i}@example.test` })
    const c = (await api('/diary')).ceremonies[0]
    await api(`/ceremonies/${c.id}`, 'POST', { what: 'quote', fee: 65000, deposit: 15000 })
    await api(`/ceremonies/${c.id}`, 'POST', { what: 'payment', amount: 15000 })
  },
  screens: [['Site', '/', 'sounds like the two of you'], ['Diary', '/?admin', 'Rosa and Idris']],
}
