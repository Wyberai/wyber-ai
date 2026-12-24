// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/aim', 'POST', { hours: 16, adult: true })
    await api('/start', 'POST', { at: new Date(Date.now() - 23 * 36e5).toISOString() })
    await api('/stop', 'POST', { feel: 'Good' })
  },
  screens: [['Timer', '/', 'eating window'], ['History', 'History📈', 'in a row'], ['Pattern', 'Pattern⚖', 'Your pattern']],
}
