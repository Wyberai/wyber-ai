// Sample activity and screens for the store pictures.
const screens = [['Log', '/', 'New reading'], ['Trend', 'Trend📈', 'Two weeks'], ['Clinic', '/', 'Mark as reviewed']]
export default {
  async demo(api) {
    for (let back = 6; back >= 0; back--) {
      const date = new Date(Date.now() - back * 86400000).toISOString().slice(0, 10)
      for (const [time, tenths, context] of [['07:10', 56 + back * 3, 'fasting'], ['13:30', 79 + (back % 3) * 9, 'after meal']]) await api('/readings', 'POST', { date, time: back ? time : '00:05', tenths, context })
    }
    await api('/links', 'POST', { label: 'Diabetes nurse' })
    const d = await api('/readings')
    screens[2][1] = `/?clinic=${d.links[0].token}`
  },
  screens,
}
