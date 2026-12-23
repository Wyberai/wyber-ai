// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/goal', 'POST', { metres: 2000 })
    const done = await api('/swims', 'POST', { pool: 25 })
    for (const [stroke, lengths, seconds] of [['freestyle', 4, 105], ['breaststroke', 8, null], ['freestyle', 16, 468]]) await api(`/swims/${done.id}/rep`, 'POST', { stroke, lengths, seconds })
    await api(`/swims/${done.id}/finish`, 'POST', {})
    const live = await api('/swims', 'POST', { pool: 25 })
    await api(`/swims/${live.id}/rep`, 'POST', { stroke: 'freestyle', lengths: 8, seconds: 224 })
  },
  screens: [['Pool', '/', 'Add a set'], ['Log', 'Log📒', 'Download my swims'], ['Bests', 'Bests🏅', 'Freestyle bests']],
}
