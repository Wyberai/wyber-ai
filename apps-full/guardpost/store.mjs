// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const ids = []
    for (const [name, client] of [['Harbour Warehouse', 'Portside Logistics'], ['Meridian Offices', 'Meridian Group'], ['Eastgate Retail Park', 'Eastgate Estates']]) {
      const { id } = await api('/sites', 'POST', { name, client, every: 60, instructions: 'Check the loading doors are secured.' })
      ids.push(id)
      for (const p of ['Main gate', 'Loading bay', 'Plant room']) await api(`/sites/${id}/points`, 'POST', { name: p })
    }
    await api('/duty/start', 'POST', { siteId: ids[0] })
    const pts = await api(`/sites/${ids[0]}/points`)
    for (const p of pts) await api('/duty/scan', 'POST', { code: p.code })
    await api('/duty/scan', 'POST', { code: pts[0].code })
    await api('/incidents', 'POST', { siteId: ids[0], severity: 'high', what: 'Loading bay shutter found raised. Secured and keyholder called.' })
    await api('/incidents', 'POST', { siteId: ids[1], severity: 'low', what: 'Stairwell light out on level two.' })
  },
  screens: [['Watch', '/', 'Harbour Warehouse'], ['On duty', 'On duty', 'Loading bay'], ['Incidents', 'Incidents', 'shutter']],
}
