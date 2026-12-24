// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [title, seasons, where_, with_] of [['The Lighthouse Keepers', '8, 10', 'Library DVD', 'Mum'], ['Night Ferry', '6', 'Online', ''], ['Allotment Wars', '10, 10, 12', 'Terrestrial', 'Raj']]) await api('/shows', 'POST', { title, seasons, where_, with_ })
    const d = await api('/shows')
    await api(`/shows/${d.shows[0].id}/watch`, 'POST', { n: 13 })
    await api(`/shows/${d.shows[2].id}/watch`, 'POST', { n: 5 })
  },
  screens: [['Now', '/', 'Allotment Wars'], ['Queue', 'Queue🎬', 'Add a series'], ['Me', 'Me⚙', 'home screen']],
}
