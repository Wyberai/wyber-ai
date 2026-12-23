// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/offices', 'POST', { name: 'Fielding & Co', address: '2nd floor, 14 Mill St', email: 'f@example.test', allowance: 800 })
    await api('/offices', 'POST', { name: 'Harbour Studio', address: 'Unit 3, Quay Works', email: 'h@example.test', allowance: 0 })
    const k = await api('/kitchen')
    for (const [i, person] of ['Ana', 'Bilal', 'Cleo', 'Dom', 'Esi', 'Finn'].entries()) await api('/public/office/' + k.offices[i % 2].link, 'POST', { action: 'add', date: k.date, person, dish: k.dishes[i % 4].id, note: i === 2 ? 'no sesame' : '' })
  },
  screens: [['Menu', '/?menu', 'Miso noodle salad'], ['Kitchen', '/', 'Fielding']],
}
