// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const a = await api('/draws', 'POST', { spread: 'three', question: 'The new allotment' })
    await api(`/draws/${a.id}`, 'POST', { note: 'Start small and see what takes.' })
    await api('/draws', 'POST', { spread: 'one' })
  },
  screens: [['Draw', '/', 'A new draw'], ['Notebook', 'Notebook📖', 'Download my notebook'], ['Patterns', 'Patterns✨', 'What keeps appearing']],
}
