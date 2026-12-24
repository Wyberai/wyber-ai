// Sample activity and screens for the store pictures. Patients are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/clinic')
    const x = new Date(today + 'T12:00:00Z')
    do x.setUTCDate(x.getUTCDate() + 1); while (x.getUTCDay() === 0)
    const date = x.toISOString().slice(0, 10)
    for (const [i, name, time, flags] of [[0, 'Elena Frost', '09:00', []], [1, 'Grant Yule', '10:15', ['thinners']]]) await api('/public/patients', 'POST', { name, time, date, flags, born: '1985-04-02', aim: 'Lower back ache after sitting.', phone: '07000 000000', email: `s${i}@example.test` })
  },
  screens: [['Site', '/', 'clear expectations'], ['Diary', '/?admin', 'Elena Frost'], ['Patients', 'Patients', 'Grant Yule']],
}
