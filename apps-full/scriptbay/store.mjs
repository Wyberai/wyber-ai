// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const script = '[cold open] I spent thirty days building one thing in public, and on day nine I almost threw it away. Here is what changed my mind, and what it cost. '.repeat(8)
    const add = async (title, stages, extra = {}) => {
      const { id } = await api('/videos', 'POST', { title, interest: 4, effort: 2 })
      if (stages) await api('/videos/' + id, 'PATCH', { script, ...extra })
      for (const s of ['scripted', 'filmed', 'edited'].slice(0, stages)) await api(`/videos/${id}/stage`, 'POST', { stage: s })
      return id
    }
    await add('Ten tools I stopped paying for', 0)
    await add('A desk tour nobody asked for', 0)
    await add('Thirty days, one project', 1, { publish: later(9) })
    await add('How I plan a week of videos', 3, { publish: later(2), sponsor: 'Notely', fee: 40000 })
    const out = await add('I rebuilt my studio for less', 3)
    for (const item of ['Thumbnail made', 'Title tested', 'Description and links', 'Captions checked', 'End screen set']) await api(`/videos/${out}/check`, 'POST', { item, done: true })
    await api(`/videos/${out}/stage`, 'POST', { stage: 'published', url: 'https://example.test/v' })
    await api(`/videos/${out}/stats`, 'POST', { views: 48200, watch: 57, earned: 21300 })
  },
  screens: [['Pipeline', '/', 'Thirty days'], ['Schedule', 'Schedule', 'Week of'], ['Results', 'Results', 'rebuilt my studio']],
}
