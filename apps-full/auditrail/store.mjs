// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { user } = await api('/me')
    for (const [title, likelihood, impact, act] of [['Former staff still have access', 4, 5, true], ['Backups never test-restored', 3, 5, true], ['No password manager in finance', 4, 3, false], ['Visitor log incomplete', 3, 2, false], ['Old laptop not wiped', 2, 4, true]]) {
      const { number } = await api('/findings', 'POST', { auditId: 'a1', title, likelihood, impact })
      if (act) await api(`/findings/${number}/assign`, 'POST', { ownerId: user.id })
    }
  },
  screens: [['Findings', '/', 'Former staff'], ['Heat map', 'Heat map', 'Likelihood'], ['Audits', 'Audits', 'Annual security review']],
}
