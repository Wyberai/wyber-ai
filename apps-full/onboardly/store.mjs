// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [name, role, start, tick] of [['Imani Brooks', 'Designer', 12, 2], ['Oskar Lind', 'Account manager', 5, 4], ['Priya Menon', 'Developer', -8, 6]]) {
      const { id } = await api('/starters', 'POST', { name, role, start: day(start), planId: 'p1', email: name.split(' ')[0].toLowerCase() + '@example.test', buddy: 'Sam' })
      const { steps } = await api('/starters/' + id)
      let n = 0
      for (const s of steps) if (n < tick && !s.after_id) { await api('/steps/' + s.id, 'POST', { state: 'complete' }); n++ }
    }
  },
  screens: [['Starters', '/', 'Imani Brooks'], ['To do', 'To do', 'Welcome meeting'], ['Checklists', 'Checklists', 'Office starter']],
}
