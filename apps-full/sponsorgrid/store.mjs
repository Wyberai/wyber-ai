// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [company, packageId, stages] of [['Orbit Bank', 'p1', ['signed']], ['Fernway', 'p2', ['signed']], ['Juniper', 'p2', ['verbal']], ['Halden', 'p3', ['signed']], ['Brightwire', 'p3', ['pitched']], ['Quill', 'p4', []]]) {
      const { id } = await api('/sponsors', 'POST', { company, contact: 'Alex', email: company.toLowerCase().replace(' ', '') + '@example.test', packageId })
      for (const stage of stages) await api('/sponsors/' + id, 'PATCH', { stage })
    }
  },
  screens: [['The grid', '/', 'Orbit Bank'], ['Pipeline', 'Pipeline', 'Verbal yes'], ['Prospectus', '/?prospectus', 'Headline']],
}
