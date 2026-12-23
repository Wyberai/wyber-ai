// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const today = new Date().toLocaleDateString('en-CA')
    for (const name of ['Ana Ruiz', 'Piotr Zielinski', 'Kofi Mensah', 'Mei Lin']) await api('/pickers', 'POST', { name })
    const trays = [[101, 4200], [102, 3900], [103, 5100], [101, 4400], [104, 2800], [103, 4700], [102, 4100], [101, 3900]]
    for (const [picker, grams] of trays) await api('/tallies', 'POST', { picker, crop: 'strawberries', grams })
    for (const picker of [101, 102, 103, 104]) await api('/hours', 'POST', { picker, date: today, hours: 6 })
  },
  screens: [['Weigh station', '/', 'Kofi Mensah'], ['Pickers', 'Pickers', 'Mei Lin'], ['Pay', 'Pay', 'top-up']],
}
