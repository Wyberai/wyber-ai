// Sample activity and screens for the store pictures. Climbers are made up.
export default {
  async demo(api) {
    for (const [i, name, born, guardian] of [[0, 'Noor Haddad', '1995-04-02', ''], [1, 'Theo Marsh', '2014-06-11', 'Ana Marsh']]) await api('/public/climbers', 'POST', { name, born, guardian, agree: true, email: `c${i}@example.test` })
    const d = await api('/desk')
    await api(`/climbers/${d.climbers[0].id}`, 'POST', { what: 'belay' })
    await api(`/climbers/${d.climbers[0].id}`, 'POST', { what: 'pass' })
  },
  screens: [['Site', '/', 'summit of the wall'], ['Register', '/?admin', 'free climbers in today'], ['Climbers', 'Climbers', 'Theo Marsh']],
}
