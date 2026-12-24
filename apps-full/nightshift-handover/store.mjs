// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const add = (area, priority, title, body) => api('/notes', 'POST', { area, priority, title, body })
    await add('Gate and security', 'urgent', 'East gate not latching', 'Held with a chain for now. Locksmith due 07:00, someone must let them in.')
    const b = await add('Plant', 'important', 'Forklift 3 charger fault', 'Red light after an hour. Moved to bay 2 charger.')
    await add('Loading bay', 'for information', 'Early delivery expected', 'Timber arrives 05:30, use door 4.')
    await api(`/notes/${b.id}/take`, 'POST', {})
    await api(`/notes/${b.id}/comment`, 'POST', { body: 'Spare fuse ordered.' })
    await api('/handovers', 'POST', { summary: 'Quiet night apart from the east gate. Please meet the locksmith.' })
  },
  screens: [['This shift', '/', 'East gate'], ['History', 'History', 'Forklift']],
}
