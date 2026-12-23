// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [i, [name, instrument]] of [['Ada Freeman', 'Violin'], ['Ben Okoro', 'Clarinet'], ['Clara Moss', 'Cello']].entries()) await api('/students', 'POST', { name, payer: name, email: `p${i}@example.test`, instrument })
    const d = await api('/school')
    for (const [i, s] of d.students.entries()) { const unit = d.units.find((u) => u.kind === s.instrument); await api('/hires', 'POST', { unit: unit.id, student: s.id }); await api('/lessons', 'POST', { student: s.id, teacher: d.teachers.find((t) => t.teaches.includes(s.instrument)).id, date: d.today, time: `1${6 + i}:00`, minutes: 30, weeks: 2 }) }
  },
  screens: [['Hire', '/?hire', 'Instruments for hire'], ['Lessons', '/', 'Ada Freeman'], ['Instruments', 'Instruments', 'VN-01']],
}
