// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/meds', 'POST', { name: 'Vitamin D', dose: '1 tablet', times: ['23:30'], per: 1, left: 40 })
    await api('/meds', 'POST', { name: 'Evening tablet', dose: '1 tablet with food', times: ['23:45'], per: 1, left: 6 })
  },
  screens: [['Today', '/', 'taken today'], ['Medicines', 'Medicines🧴', 'Add a medicine'], ['Week', 'Week📅', 'Someone you trust']],
}
