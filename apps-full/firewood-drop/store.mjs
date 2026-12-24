// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/wood')
    const dry = d.woods.filter((w) => w.stage === 'in yard')
    for (const [i, name] of ['Nell Ashby', 'Victor Lund', 'Ama Boateng'].entries()) { const z = d.zones[i % 2]; await api('/public/order', 'POST', { wood: dry[i % 2].id, zone: z.id, date: z.dates[0].date, loads: 1 + (i % 2), stack: i !== 1, name, email: `w${i}@example.test`, phone: '555 11' + i, address: `${i + 3} Orchard End`, where_to: i ? '' : 'Lean-to by the back door' }) }
  },
  screens: [['Wood', '/?wood', 'Seasoned logs, stacked for you'], ['Deliveries', '/', 'Nell Ashby'], ['Yard', 'Yard', 'BIR-26']],
}
