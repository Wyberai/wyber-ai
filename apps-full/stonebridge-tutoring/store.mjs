// Sample activity and screens for the store pictures. Families are made up.
export default {
  async demo(api) {
    for (const [i, child, parent, subject, stage] of [[0, 'Aisha', 'R. Khan', 'Maths', 'Secondary'], [1, 'Leo', 'T. Grant', 'Reading', 'Primary']]) {
      const a = await api('/public/agency')
      await api('/public/pupils', 'POST', { child, parent, subject, stage, assess: a.days[i], worry: 'Freezes when it gets hard.', phone: '07000 000000', email: `f${i}@example.test` })
    }
    const d = await api('/centre')
    const p = d.pupils[0].id
    await api(`/pupils/${p}`, 'POST', { what: 'assessed', finding: 'Strong on number, unsure of algebra.', goal: 'Solve linear equations alone.' })
    const o = (await api('/centre')).pupils[0].options[0]
    await api(`/pupils/${p}`, 'POST', { what: 'match', teacher: o.teacher, slot: o.slot })
  },
  screens: [['Site', '/', 'marks follow'], ['Matching', '/?admin', 'Leo'], ['Learners', 'Learners', 'Aisha']],
}
