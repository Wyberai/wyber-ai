// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, amount, cost] of [['Chicken thighs', '6', 450], ['Spinach', '1 bag', 130], ['Milk', '2 pints', 140], ['Cheddar cheese', 'half a block', 320], ['Leftover curry', '2 portions', 0]]) await api('/food', 'POST', { name, amount, cost })
    await api('/shopping', 'POST', { name: 'Eggs' })
  },
  screens: [['Eat first', '/', 'Chicken thighs'], ['Add', 'Add➕', 'Put something in'], ['Shop', 'Shop🛒', 'Shopping list']],
}
