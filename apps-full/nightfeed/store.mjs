// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [kind, detail, ago, ml] of [['feed', 'left', 400], ['nappy', 'wet', 390], ['sleep', 'night', 370], ['feed', 'bottle', 230, 90], ['nappy', 'both', 220], ['feed', 'right', 75]]) await api('/events', 'POST', { kind, detail, ago, ...(ml ? { ml } : {}) })
    await api('/events/stop', 'POST', { kind: 'feed' })
    await api('/events/stop', 'POST', { kind: 'sleep' })
  },
  screens: [['Now', '/', 'Left'], ['Log', 'Log📜', 'Download the log'], ['Week', 'Week📊', 'Feeds a day']],
}
