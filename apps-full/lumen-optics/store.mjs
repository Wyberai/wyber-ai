// Sample activity and screens for the store pictures. Patients are made up.
export default {
  async demo(api) {
    const d = new Date(Date.now() + 86400000 * 3); if (d.getDay() === 0) d.setDate(d.getDate() + 1)
    const date = d.toISOString().slice(0, 10)
    for (const [i, name, time] of [[0, 'G. Pallister', '09:45'], [1, 'Y. Haddad', '11:15']]) await api('/public/visits', 'POST', { kind: 'Eye test', date, time, name, born: '1980-04-02', phone: '07000 000000', email: `p${i}@example.test` })
    const p = (await api('/practice')).patients[0]
    await api(`/patients/${p.id}/prescription`, 'POST', { rsph: -1.5, rcyl: -0.5, raxis: 90, lsph: -1.25, lcyl: 0, laxis: 0, pd: 63, advice: 'Screen breaks.' })
    await api(`/patients/${p.id}/order`, 'POST', { frame: 'Tortoise round', lens: 'Single vision', price: 16500 })
  },
  screens: [['Site', '/', 'forget you are wearing'], ['Diary', '/?admin', 'Y. Haddad'], ['Lab', 'Lab', 'Tortoise round']],
}
