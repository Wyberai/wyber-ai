// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/plans')
    for (const [i, [name, area]] of [['Meera Iyer', 'Old Town'], ['Joel Mathew', 'Riverside'], ['Farah Khan', 'Station Road'], ['Ben Okri', 'Old Town']].entries()) await api('/public/join', 'POST', { plan: d.plans[1 + (i % 2)].id, name, email: `t${i}@example.test`, phone: '555 09' + i, area, address: `${i + 4} Lamp Lane`, notes: i ? '' : 'Less chilli' })
    const k = await api('/kitchen')
    for (const s of k.subs) await api(`/subs/${s.id}/pay`, 'POST', {})
    for (const p of d.plans) for (const w of p.week) await api('/menus', 'POST', { date: w.date, plan: p.id, dishes: 'Toor dal, bhindi, jeera rice, four rotis' })
  },
  screens: [['Plans', '/?plans', 'Trial week'], ['Today', '/', 'to cook'], ['Subscribers', 'Subscribers', 'Meera Iyer']],
}
