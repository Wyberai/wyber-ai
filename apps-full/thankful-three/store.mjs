// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/nights', 'POST', { things: ['The bread came out well', 'Rosa waited for me', 'Rain on the skylight'], who: 'Rosa' })
  },
  screens: [['Tonight', '/', 'Three good things'], ['Back', 'Back📖', 'Who keeps turning up'], ['Me', 'Me⚙', 'home screen']],
}
