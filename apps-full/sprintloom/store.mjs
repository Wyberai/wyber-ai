// Sample activity and screens for the store pictures.
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
export default {
  async demo(api) {
    const { id } = await api('/sprints', 'POST', { projectId: 'p1', name: 'Sprint 1', goal: 'Smoother checkout', finish: day(12) })
    for (const i of [0, 1, 2, 3, 4]) await api('/issues/i' + i, 'PATCH', { sprintId: id })
    await api(`/sprints/${id}/start`, 'POST', {})
    for (const [i, status] of [[0, 'done'], [1, 'doing'], [2, 'review']]) await api('/issues/i' + i, 'PATCH', { status })
  },
  screens: [['Board', '/', 'In progress'], ['Backlog', 'Backlog', 'WEB-'], ['Reports', 'Reports', 'Burndown']],
}
