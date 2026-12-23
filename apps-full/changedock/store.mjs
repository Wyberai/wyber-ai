// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [title, entries, live] of [['First light', [{ kind: 'new', body: 'Shared dashboards you can send to anyone on the team.' }], true], ['Faster search', [{ kind: 'improved', body: 'Search results appear as you type.' }, { kind: 'fixed', body: 'Exports keep their column order.' }], true], ['Calendar sync', [{ kind: 'new', body: 'Two-way sync with your calendar.' }], false]]) {
      const { id } = await api('/releases', 'POST', { title, entries })
      if (live) await api(`/releases/${id}/publish`, 'POST', {})
    }
  },
  screens: [['Releases', '/', 'Calendar sync'], ['Subscribers', 'Subscribers', 'Subscribers'], ['Public changelog', '/?changelog', 'Faster search']],
}
