// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, icon] of [['Morning walk', '🏃'], ['Read ten pages', '📖'], ['Stretch', '🧘']]) {
      const { id } = await api('/habits', 'POST', { name, icon, days: [0, 1, 2, 3, 4, 5, 6] })
      for (let i = 5; i >= (name === 'Stretch' ? 1 : 0); i--) { const d = new Date(Date.now() - i * 864e5); await api(`/habits/${id}/mark`, 'POST', { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, state: 'done' }) }
    }
  },
  screens: [['Today', '/', 'kept today'], ['Streaks', 'Streaks🔥', 'Morning walk'], ['Me', 'Me⚙', 'home screen']],
}
