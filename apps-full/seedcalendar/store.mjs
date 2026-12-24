// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    // The frost date is set around today so something is due in the pictures.
    await api('/frost', 'POST', { date: new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10) })
    for (const library of ['Broad bean', 'Lettuce', 'Carrot', 'Courgette', 'Radish']) await api('/crops', 'POST', { library })
    const d = await api('/year')
    const first = d.sowings.find((s) => s.stage === 'due')
    if (first) await api(`/sowings/${first.id}/sown`, 'POST', { seeds: 20 })
  },
  screens: [['This week', '/', 'to sow'], ['Sown', 'Sown📅', 'Plan'], ['Crops', 'Crops🥕', 'Your own crop']],
}
