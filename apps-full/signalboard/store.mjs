// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/board')
    const at = (n) => d.components.find((c) => c.name === n).id
    const done = await api('/incidents', 'POST', { title: 'Emails delayed', impact: 'degraded', components: [at('Email delivery')], body: 'Messages are arriving late.' })
    await api(`/incidents/${done.id}/update`, 'POST', { state: 'resolved', body: 'Queue cleared.', cause: 'A provider throttled our sending.' })
    const live = await api('/incidents', 'POST', { title: 'API errors', impact: 'partial outage', components: [at('API')], body: 'Some requests are failing with errors.' })
    await api(`/incidents/${live.id}/update`, 'POST', { state: 'identified', body: 'We have found the failing server and are replacing it.' })
  },
  screens: [['Incidents', '/', 'API errors'], ['Public status', '/?status', 'API errors']],
}
