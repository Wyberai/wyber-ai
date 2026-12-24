// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/today')
    for (const i of [0, 1, 0, 2]) await api('/drinks', 'POST', { cup: d.cups[i].id })
  },
  screens: [['Today', '/', 'Plan one for later'], ['Week', 'Week📊', 'Last seven days'], ['Cups', 'Cups🥛', 'Daily amount']],
}
