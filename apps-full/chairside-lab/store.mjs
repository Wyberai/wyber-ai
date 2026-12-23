// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/practices', 'POST', { name: 'Elm Street Dental', email: 'elm@example.test' })
    const { practices } = await api('/bench')
    const made = []
    for (const [patient, product, teeth, n] of [['RK-204', 'Zirconia crown', '14', 3], ['JM-118', 'E-max veneer', '11, 21', 1], ['AS-077', 'Night guard', 'upper', 0], ['PL-310', 'Full denture', 'lower', 2], ['TB-052', 'Zirconia crown', '36', 4]]) {
      const c = await api('/cases', 'POST', { practice: practices[0].id, patient, product, teeth, shade: 'A2' })
      made.push(c)
      for (let i = 0; i < n; i++) await api(`/cases/${c.id}/advance`, 'POST', {})
    }
    await api(`/cases/${made[1].id}/ask`, 'POST', { question: 'Match to 12 or go a shade lighter?' })
  },
  screens: [['Bench', '/', 'Elm Street Dental'], ['Practices', 'Practices', 'Price list'], ['Reports', 'Reports', 'Billing']],
}
