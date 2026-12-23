// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [tag, pen] of [['UK204', 'Parlour'], ['UK219', 'Parlour'], ['UK233', 'Far field']]) await api('/animals', 'POST', { tag, kind: 'Cow', pen })
    await api('/medicines', 'POST', { name: 'Example antibiotic', meat_days: 28, milk_days: 4 })
    const d = await api('/barn')
    await api('/courses', 'POST', { medicine: d.medicines[0].id, animals: [d.animals[0].id, d.animals[1].id], doses: 3, every: 1, reason: 'Mastitis' })
    const first = (await api('/barn')).due[0]
    await api(`/doses/${first.id}/give`, 'POST', { amount: '10 ml', batch: 'B7741' })
  },
  screens: [['Due', '/', 'UK233'], ['Herd', 'Herd🏷', 'Book treatment'], ['Book', 'Book📒', 'Download the medicine book']],
}
