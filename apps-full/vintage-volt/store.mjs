// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [serial, maker, model, kind, year, cost, price, done] of [['TT-1182', 'Kestrel', 'K-200', 'Turntable', 1977, 6000, 24000, 'New belt and stylus, speed set'], ['AM-0457', 'Oriole', 'A60', 'Amplifier', 1981, 9000, 31000, 'Recapped the power supply'], ['RR-9031', 'Halden', 'Mk II', 'Tape deck', 1974, 12000, 0, 'Cleaned heads']]) { await api('/units', 'POST', { serial, maker, model, kind, year, grade: 'B', cost, story: 'From a smoke-free loft, one owner.' }); let b = await api('/bench'); const u = b.units.find((x) => x.serial === serial); await api(`/units/${u.id}/work`, 'POST', { done, part_cost: 1800, minutes: 75 }); if (price) await api(`/units/${u.id}/pass`, 'POST', { checks: b.checks, price }) }
    const s = await api('/public/units')
    await api('/public/reserve', 'POST', { unit: s.units.find((u) => u.serial === 'AM-0457').id, name: 'Nadia Ferris', email: 'n@example.test' })
  },
  screens: [['Shop', '/?shop', 'K-200'], ['Bench', '/', 'RR-9031']],
}
