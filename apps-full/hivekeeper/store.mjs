// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { id: apiary } = await api('/apiaries', 'POST', { name: 'Orchard', place: 'behind the cider barn' })
    const looks = [{ brood: 4, stores: 3 }, { brood: 4, stores: 5 }, { brood: 3, stores: 1 }, { brood: 3, stores: 3, mites: 4.2 }, { brood: 5, stores: 4 }, { brood: 4, stores: 3 }]
    for (const [i, look] of looks.entries()) {
      const { id } = await api('/hives', 'POST', { apiary, code: 'O' + (i + 1), queenYear: 2025 })
      await api(`/hives/${id}/inspect`, 'POST', { queen: true, ...look })
      if (i === 1) await api(`/hives/${id}/harvest`, 'POST', { grams: 12400 })
    }
  },
  screens: [['Yard', '/', 'Orchard'], ['Records', 'Records', 'Harvests']],
}
