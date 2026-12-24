// Sample activity and screens for the store pictures. Families are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/practice')
    const add = (n) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    for (const [i, name, days] of [[0, 'Priya Nandakumar', 130], [1, 'Rosa Whelan', 60]]) await api('/public/families', 'POST', { name, due: add(days), chat: add(2), first: !i, message: '', phone: '07000 000000', email: `z${i}@example.test` })
    const f = (await api('/caseload')).families[0]
    await api(`/families/${f.id}`, 'POST', { what: 'take' })
    await api(`/families/${f.id}`, 'POST', { what: 'visit', date: add(3), time: '10:00', kind: 'Antenatal visit' })
  },
  screens: [['Site', '/', 'remembers your name'], ['Families', '/?admin', 'Priya Nandakumar'], ['Diary', 'Diary', 'Rosa Whelan']],
}
