// Sample activity and screens for the store pictures.
const screens = [['Family', '/', 'Skateboard'], ['Child', '/', 'Spare coins'], ['Me', 'Me⚙', 'home screen']]
export default {
  async demo(api) {
    await api('/kids', 'POST', { name: 'Maya', weekly: 500 })
    const [k] = (await api('/family')).kids
    await api(`/kids/${k.id}/money`, 'POST', { what: 'Birthday', amount: 2000 })
    await api(`/kids/${k.id}/goals`, 'POST', { name: 'Skateboard', price: 4500 })
    await api(`/kids/${k.id}/jobs`, 'POST', { name: 'Walk the dog', pays: 200 })
    const k2 = (await api('/family')).kids[0]
    await api(`/public/kid/${k2.token}/save`, 'POST', { goal: k2.goals[0].id, amount: 1500 })
    await api(`/public/kid/${k2.token}/job`, 'POST', { job: k2.jobs[0].id })
    // The child's own page is at their private link; the last picture returns home first.
    screens[1][1] = `/?kid=${k2.token}`
    screens.splice(2, 1, ['Family', '/', 'Walk the dog'])
  },
  screens,
}
