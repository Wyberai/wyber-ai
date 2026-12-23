// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/lenses')
    const t = Date.parse(d.today + 'T12:00:00Z')
    const date = (n) => new Date(t + n * 864e5).toISOString().slice(0, 10)
    for (const [i, name] of ['Iris Fontaine', 'Ade Balogun', 'Kasper Holt'].entries()) await api('/public/reserve', 'POST', { model: d.lenses[i].id, starts: date(i === 0 ? 0 : i * 4), ends: date(i === 0 ? 2 : i * 4 + 6), name, email: `l${i}@example.test`, phone: '555 12' + i, cover: i === 1 ? 'own insurance' : 'deposit' })
    const b = await api('/bench')
    await api(`/loans/${b.loans[0].id}/out`, 'POST', { id_seen: true, condition: 'Clean glass, no marks' })
  },
  screens: [['Lenses', '/?lenses', 'Glass for the job'], ['Counter', '/', 'Iris Fontaine'], ['Lens case', 'Lens case', 'S24-0113']],
}
