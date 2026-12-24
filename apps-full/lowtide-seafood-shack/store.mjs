// Sample activity and screens for the store pictures. Customers are made up.
// Orders can only be placed during opening hours, so the pictures show the board.
export default {
  async demo(api) {
    for (const [dish, portions, boat] of [['Crab roll', 24, 'Kittiwake'], ['Fish bap', 30, 'Provider'], ['Chowder cup', 18, 'Provider'], ['Chips', 60, ''], ['Oyster six', 8, 'Kittiwake']]) await api('/board', 'POST', { dish, portions, boat })
    const b = await api('/public/board')
    if (b.slots.length) await api('/public/orders', 'POST', { name: 'Ola', phone: '07000 000000', slot: b.slots[0], items: { 'Crab roll': 2, Chips: 1 } })
  },
  screens: [['Site', '/', 'on the wall'], ['Hatch', '/?admin', 'hatch open'], ['Catch', 'Catch', 'Crab roll']],
}
