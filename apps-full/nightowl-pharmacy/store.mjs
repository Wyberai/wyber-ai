// Sample activity and screens for the store pictures. All people are invented.
export default {
  async demo(api) {
    for (const [name, born, allergies, meds] of [['Ada Example', '1951-04-12', 'penicillin', ['Amlodipine 5mg', 'Atorvastatin 20mg']], ['Ben Sample', '1978-09-30', 'none', ['Salbutamol inhaler 100mcg']]]) { await api('/patients', 'POST', { name, born, email: name.split(' ')[0].toLowerCase() + '@example.test', allergies }); const p = (await api('/patients')).find((x) => x.name === name); for (const medicine of meds) await api(`/patients/${p.id}/repeats`, 'POST', { medicine, directions: 'As your prescriber told you', days: 28, left: 5, review_by: '2030-01-01' }); const q = (await api('/patients')).find((x) => x.name === name); await api('/public/me/' + q.link, 'POST', { born, action: 'ask', repeats: q.repeats.map((r) => r.id) }) }
    const c = await api('/counter')
    await api(`/requests/${c.queue[0].id}/decide`, 'POST', { decision: 'approve' })
  },
  screens: [['Home', '/?home', 'Repeat prescriptions'], ['Counter', '/', 'Ada Example']],
}
