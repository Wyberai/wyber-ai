// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [title, key, bpm, seconds, tuning] of [['Harbour Lights', 'G', 112, 215, 'Standard'], ['Paper Boats', 'D', 96, 248, 'Drop D'], ['Night Bus', 'Em', 128, 190, 'Standard']]) await api('/songs', 'POST', { title, key, bpm, seconds, tuning })
    const d = await api('/bag')
    const { id } = await api('/setlists', 'POST', { name: 'The Cellar', date: d.today, slot: 30 })
    for (const s of d.songs) await api(`/setlists/${id}`, 'POST', { song: s.id, what: 'add' })
    await api(`/songs/${d.songs[0].id}/ready`, 'POST', { level: 2 })
  },
  screens: [['Set', '/', 'The Cellar'], ['Songs', 'Songs🎵', 'Add a song'], ['Me', 'Me⚙', 'home screen']],
}
