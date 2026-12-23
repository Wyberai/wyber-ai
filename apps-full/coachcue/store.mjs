// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/people', 'POST', { name: 'Tess Albright', email: 'tess@example.test', password: 'preview-only-pass' })
    const d = await api('/plan')
    const today = d.today
    await api('/sessions_', 'POST', { title: 'Hill repeats', date: today, minutes: 45, parts: ['10 min easy', '6 × hill, jog down', '10 min easy'], athletes: d.athletes.map((a) => a.id) })
    const mine = (await api('/plan')).mine[0]
    await api(`/sessions_/${mine.id}/start`, 'POST', {})
    await api(`/sessions_/${mine.id}/part`, 'POST', { part: 0 })
  },
  screens: [['Next', '/', 'Hill repeats'], ['Log', 'Log📓', 'Load this week'], ['Squad', 'Squad📣', 'Write a session']],
}
