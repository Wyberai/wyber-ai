// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/words', 'POST', { list: 'Spanish', words: [['madrugar', 'to get up very early'], ['sobremesa', 'talk at the table after a meal'], ['estrenar', 'to use something for the first time'], ['friolero', 'someone who feels the cold']].map(([word, meaning]) => ({ word, meaning })) })
  },
  screens: [['Learn', '/', 'Show the meaning'], ['Words', 'Words📚', 'Practising'], ['Add', 'Add＋', 'Add words']],
}
