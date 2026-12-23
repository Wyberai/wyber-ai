// Sample activity and screens for the store pictures.
const screens = [['Rooms', '/', 'Friday dinner'], ['Ask', 'Ask➕', 'Ask the group'], ['Ballot', '/', 'order of preference']]
export default {
  async demo(api) {
    const { id } = await api('/rooms', 'POST', { question: 'Friday dinner', voters: 'Ana\nRaj\nMia' })
    for (const label of ['Noodle bar', 'The Anchor', 'Pizza at home']) await api(`/rooms/${id}/options`, 'POST', { label })
    const [r] = (await api('/rooms')).rooms
    await api(`/rooms/${id}/open`, 'POST', { options: r.options.map((o) => o.id) })
    screens[2][1] = `/?ballot=${r.voters[0].token}`
  },
  screens,
}
