// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const y = Number(new Date().getFullYear())
    for (const [name, maker, colour, goes, from, to, count] of [['Hillside Red', 'Vale Farm', 'red', 'lamb, mushrooms', y - 2, y, 3], ['Estuary White', 'Saltings', 'white', 'fish, goat cheese', y - 1, y + 2, 6], ['Old Orchard', 'Vale Farm', 'sweet', 'blue cheese, tart', y + 2, y + 9, 2]]) await api('/wines', 'POST', { name, maker, colour, goes, from, to, count, vintage: from - 2, rack: 'B2', price: 1800 })
  },
  screens: [['Tonight', '/', 'Hillside Red'], ['Cellar', 'Cellar🍾', 'Add bottles'], ['Me', 'Me⚙', 'home screen']],
}
