// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [what, cents, category] of [['Bakery', 640, 'Food'], ['Bus pass', 4200, 'Getting about'], ['Cinema', 2400, 'Fun'], ['Market veg', 1850, 'Food'], ['Hardware shop', 990, '']]) await api('/spends', 'POST', { what, cents, category })
  },
  screens: [['Snap', '/', 'this month'], ['Sort', 'Sort🗂', 'to sort'], ['Budget', 'Budget🎯', 'Set a budget']],
}
