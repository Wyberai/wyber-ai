// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, piece, craft] of [[0, 'G. Ashworth', 'Spindle back chair', 'Wood'], [1, 'T. Iqbal', 'Mantel clock case', 'Wood']]) await api('/public/pieces', 'POST', { name, piece, craft, story: 'It was my grandmother’s.', email: `h${i}@example.test` })
  },
  screens: [['Site', '/', 'your grandmother sat in'], ['Bench', '/?admin', 'Spindle back chair']],
}
