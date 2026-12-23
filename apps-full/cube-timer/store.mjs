// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const ms of [24310, 22870, 26040, 21990, 23450, 20980, 25120]) {
      const { scramble } = await api('/timer?puzzle=3x3')
      await api('/solves', 'POST', { puzzle: '3x3', ms, scramble })
    }
  },
  screens: [['Timer', '/', 'Hold, then release'], ['Times', 'Times📒', 'Download my times'], ['Club', 'Club🏆', 'table']],
}
