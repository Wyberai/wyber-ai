// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const start = new Date(Date.now() - 5 * 864e5).toLocaleDateString('en-CA')
    const { id } = await api('/cohorts', 'POST', { courseId: 'c1', name: 'Spring group', start, seats: 24 })
    const { code } = await api('/cohorts/' + id)
    for (const name of ['Amara Obi', 'Lukas Weber', 'Mei Tan']) await api('/public/join/' + code, 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    const { roster } = await api('/cohorts/' + id)
    for (const s of roster.slice(0, 2)) await api(`/public/learn/${s.token}/l1`, 'POST', { work: 'My reader is a busy manager who skims on a phone between meetings.' })
  },
  screens: [['Cohorts', '/', 'Spring group'], ['Review', 'Review', 'busy manager'], ['Courses', 'Courses', 'Lead with the answer']],
}
