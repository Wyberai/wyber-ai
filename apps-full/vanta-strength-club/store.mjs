// Sample activity and screens for the store pictures. Lifters are made up.
export default {
  async demo(api) {
    for (const [name, goal] of [['Rowan Pike', 'Carrying shopping up four floors'], ['Meg Adair', 'First pull-up']]) {
      const c = await api('/public/club')
      const s = c.sessions.find((x) => !x.barbell)
      await api('/public/trial', 'POST', { name, goal, email: `${name.split(' ')[0]}@example.test`, class: s.id, date: s.date })
    }
  },
  screens: [['Site', '/', 'without the mirrors'], ['Classes', '/?admin', 'Foundations'], ['Lifters', 'Lifters', 'Rowan Pike']],
}
