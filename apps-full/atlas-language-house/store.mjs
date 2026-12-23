// Sample activity and screens for the store pictures. Learners are made up.
export default {
  async demo(api) {
    const s = await api('/public/school')
    const c = s.classes.find((x) => x.language === 'Spanish' && x.level === 'New')
    for (const name of ['Bea Lowe', 'Omar Said', 'Kit Varga']) {
      const r = await api('/public/learners', 'POST', { language: 'Spanish', name, can: [], email: `${name.split(' ')[0]}@example.test` })
      await api('/public/learner/' + r.token, 'POST', { what: 'join', class: c.id })
    }
  },
  screens: [['Site', '/', 'Speak on day one'], ['Classes', '/?admin', 'Beginner evenings'], ['Learners', 'Learners', 'Omar Said']],
}
