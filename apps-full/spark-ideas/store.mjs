// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const body of ['A lending shelf for tools on our street #community', 'Recipe cards that scale themselves #kitchen', 'Label every fuse in the box at last #home']) await api('/sparks', 'POST', { body })
    const d = await api('/ideas')
    await api(`/sparks/${d.sparks[0].id}/step`, 'POST', { what: 'Ask two neighbours' })
    await api(`/sparks/${d.sparks[2].id}/ship`, 'POST', {})
  },
  screens: [['Catch', '/', 'Latest'], ['Ideas', 'Ideas🌱', 'Download my ideas'], ['Me', 'Me⚙', 'home screen']],
}
