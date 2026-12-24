// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [number, serial, where] of [['2', 'E10442', 'Box by the side door'], ['4', 'E10443', 'Under the stairs'], ['6', 'E10447', 'Front wall']]) await api('/meters', 'POST', { street: 'Alder Road', number, serial, where })
    await api('/rounds', 'POST', { name: 'March' })
    const d = await api('/walk')
    await api(`/meters/${d.meters[0].id}/read`, 'POST', { value: 48213 })
  },
  screens: [['Walk', '/', 'Alder Road'], ['Meters', 'Meters🔢', 'Add a meter'], ['Rounds', 'Rounds📋', 'Download spreadsheet']],
}
