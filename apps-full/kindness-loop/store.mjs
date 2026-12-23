// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/deeds', 'POST', { what: 'Covered the early shift so a teammate could do the school run', state: 'done', shared: true })
    await api('/deeds', 'POST', { what: 'Bake something for the night crew', state: 'planned', plan: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) })
  },
  screens: [['Today', '/', 'nudge'], ['Wall', 'Wall🧱', 'school run'], ['Loop', 'My loop🔁', 'Weeks running']],
}
