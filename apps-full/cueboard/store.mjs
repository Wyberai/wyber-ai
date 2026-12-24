// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    await api('/writers', 'POST', { name: 'Noa Barak', email: 'noa@example.test' })
    const [w] = await api('/writers')
    let i = 0
    for (const [title, section, angle] of [['Who saved the seed library?', 'Features', 'Three volunteers and a biscuit tin.'], ['Water rates to rise in April', 'News', 'What it means for plot holders.'], ['A spade worth the money', 'Reviews', 'Six tested over one winter.'], ['Notes from plot 14', 'Columns', 'On giving up and starting again.']]) {
      const { id } = await api('/stories', 'POST', { title, section, angle })
      if (i < 3) await api(`/stories/${id}/commission`, 'POST', { writerId: w.id, words: 900, fee: 18000, due: later(9) })
      if (i < 2) await api(`/stories/${id}/draft`, 'POST', { body: 'The tin sits on a shelf by the kettle and holds two hundred envelopes.' })
      if (i === 1) await api(`/stories/${id}/publish`, 'POST', {})
      await api(`/stories/${id}/schedule`, 'POST', { publish: later(i * 3 + 1) }).catch(() => {})
      i++
    }
  },
  screens: [['Board', '/', 'seed library'], ['Calendar', 'Calendar', 'Mon'], ['Writers', 'Writers', 'Noa Barak']],
}
