// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const date = new Date().toLocaleDateString('en-CA')
    const { id } = await api('/shows', 'POST', { title: 'Harbour Lights Tour', date, start: '19:30', curfew: '23:00' })
    for (const [dept, label, seconds] of [['light', 'House to half', 60], ['sound', 'Walk-on music', 90], ['stage', 'Band enters', 30], ['sound', 'Set one', 2400], ['video', 'Interval loop', 900], ['stage', 'Set two', 2700]]) await api(`/shows/${id}/cues`, 'POST', { dept, label, seconds })
    for (const [kind, label, x, y] of [['drums', 'Drums', 50, 22], ['amp', 'Bass amp', 28, 30], ['keys', 'Keys', 76, 40], ['mic', 'Lead vox', 50, 68], ['monitor', 'Mon 1', 40, 84], ['monitor', 'Mon 2', 62, 84]]) await api(`/shows/${id}/items`, 'POST', { kind, label, x, y })
    for (const [name, role, time] of [['Sam', 'Front of house', '15:00'], ['Ria', 'Lighting', '15:30'], ['Jo', 'Stage manager', '14:30']]) await api(`/shows/${id}/calls`, 'POST', { name, role, time })
  },
  screens: [['Shows', '/', 'Harbour Lights'], ['Settings', 'Settings', 'Venue']],
}
