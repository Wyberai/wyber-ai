// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const soon = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10)
    await api('/subjects', 'POST', { name: 'Biology', exam: soon })
    const [s] = (await api('/study')).subjects
    await api(`/subjects/${s.id}/topics`, 'POST', { names: 'Cell structure\nEnzymes\nRespiration\nInheritance' })
    const d = await api('/study')
    await api(`/topics/${d.subjects[0].topics[0].id}/review`, 'POST', { confidence: 4, minutes: 25 })
  },
  screens: [['Today', '/', 'Biology'], ['Subjects', 'Subjects📚', 'Add a subject'], ['Week', 'Week📊', 'Minutes each day']],
}
