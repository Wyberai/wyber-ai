// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const p of ['KD 21 MLP', 'BX 70 QRT', 'LM 19 ZZA', 'NO 22 PEA', 'WY 68 RUN', 'AB 12 CDE', 'TR 55 UCK']) await api('/gate/in', 'POST', { plate: p })
    const l = await api('/public/lot')
    for (const [i, code] of ['A10', 'B3', 'E2'].entries()) await api('/public/hold', 'POST', { bay: l.bays.find((b) => b.code === code).id, plate: 'HO' + i + 'LDS', email: 'x@example.test' })
  },
  screens: [['Driver page', '/?park', 'bays free'], ['Gate', '/', 'Car in']],
}
