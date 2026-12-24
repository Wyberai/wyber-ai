// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [reg, type] of [['G-RMPA', 'Turboprop 70'], ['G-RMPB', 'Narrowbody 180'], ['G-RMPC', 'Narrowbody 180']]) await api('/fleet', 'POST', { reg, type })
    await api('/parts', 'POST', { pn: 'BRK-220', name: 'Brake wear pin', stock: 4, min: 2 })
    await api('/parts', 'POST', { pn: 'LMP-018', name: 'Nav light unit', stock: 0, min: 2 })
    await api('/orders', 'POST', { reg: 'G-RMPB', defect: 'Left nav light inoperative.', category: 'C' })
    const { number } = await api('/orders', 'POST', { reg: 'G-RMPC', defect: 'Hydraulic weep at right main gear actuator.', category: 'AOG' })
    await api(`/orders/${number}/work`, 'POST', { action: 'Actuator seal inspected, replacement in progress.' })
    const w = await api('/orders', 'POST', { reg: 'G-RMPB', defect: 'Cabin window shade jammed row 14.', category: 'B' })
    await api(`/orders/${w.number}/parts`, 'POST', { pn: 'LMP-018', qty: 1 })
  },
  screens: [['Ramp', '/', 'G-RMPC'], ['Stores', 'Stores', 'BRK-220']],
}
