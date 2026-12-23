// Sample activity and screens for the store pictures. Bed numbers only.
export default {
  async demo(api) {
    await api('/rounds', 'POST', { beds: '1 2 3 4 5' })
    let d = await api('/ward')
    for (const i of d.items) await api(`/beds/${d.round.beds[0].id}/tick`, 'POST', { label: i.label })
    await api(`/beds/${d.round.beds[1].id}/flag`, 'POST', { flag: 'Dressing needs changing' })
  },
  screens: [['Round', '/', 'Bed 1'], ['History', 'History📋', 'signed'], ['List', 'List✏️', 'The checklist']],
}
