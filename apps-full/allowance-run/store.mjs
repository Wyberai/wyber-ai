// Sample activity and screens for the store pictures.
const screens = [['Jobs', '/', 'To check'], ['Kids', 'Kids🧒', 'Add a child'], ['Child', '/', 'Saving for']]
export default {
  async demo(api) {
    await api('/kids', 'POST', { name: 'Mia' })
    for (const [what, pays, repeat] of [['Feed the cat', 100, 1], ['Wash the car', 500, 0], ['Clear the table', 50, 1]]) await api('/jobs', 'POST', { what, pays, repeat })
    const d = await api('/house')
    const url = `/public/kid/${d.kids[0].token}`
    await api(url, 'POST', { what: 'claim', job: d.jobs[0].id })
    await api(url, 'POST', { what: 'done', job: d.jobs[0].id })
    await api(url, 'POST', { what: 'goal', goal: 'a kite', amount: 1500 })
    screens[2][1] = `/?kid=${d.kids[0].token}`
  },
  screens,
}
