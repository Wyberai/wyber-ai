// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const names = ['Aisha', 'Bruno', 'Chen', 'Devi', 'Emil', 'Farah', 'Gus', 'Hollis', 'Ivy', 'Jamal']
    for (const [i, name] of names.entries()) {
      const r = await api('/classes/c1/enrol', 'POST', { name, email: name.toLowerCase() + '@example.test' })
      if (i < 5) await api(`/enrolments/${r.id}/pay`, 'POST', { amount: 18000 })
    }
    for (const name of names.slice(0, 4)) await api('/classes/c2/enrol', 'POST', { name, email: name.toLowerCase() + '@example.test' })
  },
  screens: [['Classes', '/', 'Pottery'], ['Fees', 'Fees', 'Outstanding'], ['Timetable', '/?timetable', 'Sourdough']],
}
