// Sample activity and screens for the store pictures. Pets and owners are made up.
export default {
  async demo(api) {
    const p = await api('/public/practice')
    let d = new Date(Date.now() + 86400000)
    if (d.getDay() === 0) d = new Date(d.getTime() + 86400000)
    const date = d.toISOString().slice(0, 10)
    for (const [i, pet, species, name, nervous] of [[0, 'Biscuit', 'Dog', 'G. Harlow', 'Other dogs'], [1, 'Mabel', 'Cat', 'N. Osei', 'The carrier'], [0, 'Pip', 'Small animal', 'L. Byrne', 'Loud voices']]) {
      const t = await api(`/public/times?species=${encodeURIComponent(species)}&date=${date}`)
      await api('/public/owners', 'POST', { pet, species, nervous, name, phone: '07000 000000', email: `${pet}@example.test`, service: p.services[i].id, date, time: t.times[2] })
    }
  },
  screens: [['Site', '/', 'nervous pets'], ['Patients', '/?admin', 'Cat room'], ['Records', 'Patients', 'Mabel']],
}
