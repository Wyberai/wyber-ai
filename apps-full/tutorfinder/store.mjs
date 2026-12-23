// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, subjects, levels, days, rate] of [['Aisha Khan', 'Maths, Physics', 'secondary, exam year', 'Mon, Wed', 4000], ['Tom Reyes', 'Maths', 'primary, secondary', 'Tue, Thu, Sat', 3200], ['Lucy Grant', 'English', 'secondary, adult', 'Mon, Fri', 3600]]) await api('/tutors', 'POST', { name, email: name.split(' ')[0] + '@example.test', subjects, levels, days, rate, pay: Math.round(rate * 0.65), places: 4, online: true, about: 'Patient, plain explanations.' })
    const a = await api('/agency')
    for (const t of a.tutors) await api(`/tutors/${t.id}/check`, 'POST', { ref: 'BG-' + t.name.slice(0, 2).toUpperCase() })
    for (const [i, [child, tutor, subject, day]] of [['Sam', 'Aisha Khan', 'Maths', 'Mon'], ['Ivy', 'Tom Reyes', 'Maths', 'Sat'], ['Leo', 'Lucy Grant', 'English', 'Fri']].entries()) await api('/public/request', 'POST', { tutor: a.tutors.find((t) => t.name === tutor).id, child, parent: 'Parent ' + (i + 1), email: `f${i}@example.test`, subject, level: 'secondary', day, goal: 'More confidence' })
    const b = await api('/agency')
    for (const p of b.pupils.slice(0, 2)) await api(`/pupils/${p.id}/lessons`, 'POST', { date: a.today, minutes: 60, note: 'Started on fractions and ratio.', score: 4 })
  },
  screens: [['Find', '/?find', 'Find a tutor'], ['Pupils', '/', 'Parent 1']],
}
