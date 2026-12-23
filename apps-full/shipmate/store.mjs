// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const nums = []
    for (const [ref, name, items] of [['W-1041', 'Grace Obi', [['MUG-BLU', 2], ['TEA-TOW', 1]]], ['W-1042', 'Hans Weber', [['CDL-SEA', 1]]], ['W-1043', 'Amara Cole', [['TOTE-NV', 1], ['TEA-TOW', 3]]], ['W-1044', 'Kenji Sato', [['MUG-BLU', 1]]]]) nums.push((await api('/orders', 'POST', { ref, name, email: 'buyer@example.test', address: '4 Quay Street', items: items.map(([sku, qty]) => ({ sku, qty })) })).number)
    await api(`/orders/${nums[1]}/scan`, 'POST', { sku: 'CDL-SEA' })
    await api(`/orders/${nums[3]}/scan`, 'POST', { sku: 'MUG-BLU' })
    await api(`/orders/${nums[3]}/dispatch`, 'POST', { carrierId: 'c1', tracking: 'PX 8841 220' })
  },
  screens: [['Parcels', '/', 'W-1041'], ['Pick list', 'Pick list', 'A-01'], ['Stock', 'Stock', 'Sea salt candle']],
}
