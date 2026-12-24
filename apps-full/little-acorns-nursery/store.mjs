// Sample activity and screens for the store pictures. Families are made up.
export default {
  async demo(api) {
    const on = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    for (const [name, parent, age, days] of [['Ivy', 'R. Mensah', 500, ['Mon', 'Tue', 'Wed']], ['Arlo', 'J. Whit', 1200, ['Thu', 'Fri']], ['Noor', 'S. Haddad', 800, ['Mon', 'Fri']]]) await api('/public/children', 'POST', { name, parent, born: on(-age), start: on(14), days, email: `${name}@example.test` })
    const d = await api('/nursery')
    await api(`/children/${d.children[0].id}`, 'POST', { what: 'offer' })
  },
  screens: [['Site', '/', 'Muddy knees'], ['Rooms', '/?admin', 'Saplings'], ['Waiting', 'Waiting', 'Arlo']],
}
