// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/lines', 'POST', { name: 'Italian Game', side: 'white', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5', note: 'Quick development, eyes on f7' })
    await api('/lines', 'POST', { name: 'Caro-Kann', side: 'black', moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5' })
  },
  screens: [['Drill', '/', 'to drill'], ['Lines', 'Lines📖', 'Add a line'], ['Progress', 'Progress📈', 'Most missed']],
}
