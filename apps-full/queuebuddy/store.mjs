// Sample activity and screens for the store pictures.
const screens = [['Desk', '/', 'Front desk'], ['Ticket', '/', 'ahead'], ['Join', '/?join', 'Take a number']]
export default {
  async demo(api) {
    const [l] = (await api('/queues')).lines
    for (const name of ['Priya', 'Tom', 'Aisha']) await api('/public/join', 'POST', { line: l.id, name })
    const { token } = await api('/public/join', 'POST', { line: l.id, name: 'Sam' })
    await api(`/lines_/${l.id}/next`, 'POST', { desk: 'Window 1' })
    screens[1][1] = `/?ticket=${token}`
  },
  screens,
}
