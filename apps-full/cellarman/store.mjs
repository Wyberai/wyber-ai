// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/count', 'POST', {})
    for (const [line, counted, sold] of [['lager', 3.5, 0.5], ['ale', 4, 0], ['gin', 4.2, 1], ['vodka', 13, 0], ['tonic', 2, 0]]) await api('/count/row', 'POST', { line, counted, sold })
    await api('/count/close', 'POST', {})
    await api('/orders', 'POST', { supplier: 'City Wines' })
  },
  screens: [['Stock', '/', 'House lager keg'], ['Count', 'Count', 'Past counts']],
}
