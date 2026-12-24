// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [mood, energy, tags, note] of [[4, 4, ['outdoors', 'friends'], 'Long walk by the river'], [2, 2, ['work', 'screens'], 'Back to back calls'], [5, 4, ['exercise', 'outdoors'], 'Swam before breakfast'], [3, 3, ['work'], ''], [4, 3, ['family', 'food'], 'Sunday lunch'], [2, 1, ['screens'], 'Up too late']]) await api('/checkins', 'POST', { mood, energy, tags, note })
  },
  screens: [['Check in', '/', 'How are you'], ['History', 'History🗓', 'Swam before breakfast'], ['Patterns', 'Patterns🧭', 'Last four weeks']],
}
