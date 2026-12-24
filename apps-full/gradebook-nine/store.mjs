// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const book = await api('/classes/k1')
    const d = new Date().toLocaleDateString('en-CA')
    for (const [title, categoryId, points, scores, send] of [['Cells worksheet', 'c1', 20, [18, 15, 19, 12, 20, 16], true], ['Volcano model', 'c2', 50, [44, 39, 47, 30, 49, 41], true], ['Forces test', 'c3', 40, [35, 28, 38, 22, 39, 31], false]]) {
      const { id } = await api('/classes/k1/work', 'POST', { title, categoryId, points, due: d })
      for (const [i, s] of book.students.entries()) await api(`/work/${id}/marks`, 'PATCH', { studentId: s.id, score: scores[i] })
      if (send) await api(`/work/${id}/return`, 'POST', {})
    }
    await api('/classes/k1/attendance', 'POST', { date: d, marks: { s0: 'present', s1: 'absent', s2: 'late' } })
  },
  screens: [['Marks', '/', 'Volcano model'], ['Register', 'Register', 'Save register'], ['Classes', 'Classes', 'weighted']],
}
