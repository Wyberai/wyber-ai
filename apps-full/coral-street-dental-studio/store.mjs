// Sample activity and screens for the store pictures. Patients are made up.
export default {
  async demo(api) {
    for (const [i, name, want] of [[0, 'Iris Vale', 'Clear aligners'], [1, 'Joel Amoah', 'Bonding']]) {
      const s = await api('/public/studio')
      await api('/public/patients', 'POST', { name, want, date: s.slots[0].date, time: s.slots[0].time, born: '1990-05-01', phone: '07000 000000', email: `d${i}@example.test` })
    }
    const p = (await api('/chair')).patients[0]
    const post = (body) => api(`/patients/${p.id}`, 'POST', body)
    await post({ what: 'item', name: 'Upper and lower aligners', price: 240000, why: 'Closes the gap at the front.' })
    await post({ what: 'item', name: 'Whitening afterwards', price: 22000, why: 'Only if you want it.', optional: true })
    await post({ what: 'send', months: 12, stages: 10 })
  },
  screens: [['Site', '/', 'straighter teeth'], ['Patients', '/?admin', 'Iris Vale']],
}
