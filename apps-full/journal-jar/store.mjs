// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const lines = ['Walked the long way home', 'Rain all day, soup for tea', 'She laughed at the dog for ten minutes', 'Finished the shelves', 'Quiet. Good quiet.', 'Rang my brother at last', 'First frost on the car', 'Cake at work', 'Slept well', 'Saw a heron']
    for (const [i, line] of lines.entries()) await api('/entries', 'POST', { line, mood: (i % 4) + 2, date: new Date(Date.now() - (lines.length - 1 - i) * 86400000).toLocaleDateString('en-CA') })
  },
  screens: [['Today', '/', 'One line for today'], ['Past', 'Past📖', 'Shake the jar'], ['Mood', 'Mood🌈', 'Average mood by month']],
}
