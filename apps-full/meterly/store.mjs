// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const back = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA')
    for (const [serial, place, holder, tariffId, start, step] of [['E-10421', 'Unit 1, Foundry Yard', 'Kiln & Co', 't1', 18240, 310], ['E-10422', 'Unit 2, Foundry Yard', 'Pilar Studio', 't1', 5120, 140], ['W-2201', 'Unit 3, Foundry Yard', 'Bakehouse', 't2', 903, 12]]) {
      const { id } = await api('/meters', 'POST', { serial, place, holder, email: 'accounts@example.test', tariffId })
      for (let i = 3; i >= 0; i--) await api(`/meters/${id}/readings`, 'POST', { value: start + (3 - i) * step, date: back(i * 30) })
    }
    await api('/bills', 'POST', {})
  },
  screens: [['Meters', '/', 'Foundry Yard'], ['Bills', 'Bills', 'Owed'], ['Tariffs', 'Tariffs', 'Electricity']],
}
