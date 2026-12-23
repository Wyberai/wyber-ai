// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/hives')
    for (const [i, name] of ['Clemency Ward', 'Ravi Sethi', 'Hanne Berg'].entries()) await api('/public/adopt', 'POST', { hive: d.hives[i % 2].id, shares: 1 + (i % 2), name, email: `h${i}@example.test` })
    const a = await api('/apiary')
    await api(`/hives/${a.hives[0].id}/note`, 'POST', { kind: 'visit', note: 'Queen seen, plenty of brood' })
    await api(`/hives/${a.hives[0].id}/note`, 'POST', { kind: 'harvest', note: 'First super off', grams: 9200 })
  },
  screens: [['Hives', '/?hives', 'Adopt a hive, get the harvest'], ['Apiary', '/', 'Clemency Ward'], ['New hive', 'New hive', 'Price a share']],
}
