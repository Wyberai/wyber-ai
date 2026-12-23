// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, email] of [['Robin Morgan', 'robin@example.test'], ['Jess Morgan', 'jess@example.test']]) await api('/people', 'POST', { name, email, password: 'preview-only-pass' })
    for (const [name, every, effort] of [['Bins out', 7, 1], ['Hoover downstairs', 7, 3], ['Bathroom', 14, 4], ['Dishwasher', 1, 1], ['Water the plants', 3, 1]]) await api('/chores', 'POST', { name, every, effort })
    await api('/board')
  },
  screens: [['Turns', '/', 'Yours'], ['Split', 'Split⚖', 'Going away'], ['Jobs', 'Jobs🧺', 'New job']],
}
