// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const people = ['Priya Shah', 'Tom Alder', 'Ines Moreau', 'Kofi Mensah', 'Lena Fischer', 'Marco Ruiz']
    const desk = await api('/settings')
    const date = new Date(); while (date.getDay() === 0) date.setDate(date.getDate() + 1)
    const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    let n = 0
    for (const start of [600, 690, 780, 870, 960]) for (const staffId of ['maya', 'jon', 'ana', 'sam']) {
      if ((start / 90 + staffId.length) % 2 < 1 || n >= 9) continue
      const name = people[n % people.length]
      const ok = await api('/bookings', 'POST', { serviceId: desk?.services?.[0]?.id ?? 'cut', staffId, date: today, start, name, email: name.toLowerCase().replace(' ', '.') + '@example.test' }).then(() => true, () => false)
      if (ok) n++
    }
  },
  screens: [['Online booking', '/', 'Cut'], ['Day diary', '/?desk', 'New booking']],
}
