// Sample activity and screens for the store pictures. Patients are made up.
export default {
  async demo(api) {
    for (const [i, name, goal] of [[0, 'Martin Cole', 'Running 5k again'], [1, 'Aisha Noor', 'Sleeping on my left shoulder']]) {
      const c = await api('/public/clinic')
      const s = c.slots[i * 3]
      await api('/public/patients', 'POST', { treatment: c.treatments[0].id, date: s.date, time: s.time, physio: s.physio, name, goal, phone: '07000 000000', email: `p${i}@example.test` })
    }
  },
  screens: [['Site', '/', 'stopped doing'], ['Diary', '/?admin', 'Martin Cole'], ['Patients', 'Patients', 'Running 5k']],
}
