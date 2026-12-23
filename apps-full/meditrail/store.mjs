// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/plan', 'POST', { minutes: 10, rest: [0] })
  },
  screens: [['Sit', '/', 'minutes'], ['Trail', 'Trail👣', 'Four weeks'], ['Plan', 'Plan🗓', 'Your plan']],
}
