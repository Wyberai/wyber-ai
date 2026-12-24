// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/home')
    const step = 60000 / 60 / 4
    const taps = [0, 1].flatMap((bar) => [0, 8].map((i) => Math.round((bar * 16 + i) * step) + 18))
    await api('/takes', 'POST', { groove: d.grooves[0].id, pad: 'kick', bpm: 60, taps })
  },
  screens: [['Play', '/', 'First rock beat'], ['Make', 'Make➕', 'A new groove'], ['Progress', 'Progress📈', 'Your tempos']],
}
