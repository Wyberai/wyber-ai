// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const back = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA')
    for (const [policy, incident, ago, steps] of [['HM-1001', 'Burst pipe under the kitchen sink flooded the floor.', 2, 0], ['HM-1002', 'Rear-ended at a junction; bumper and tail lights.', 9, 1], ['HM-1003', 'Flight cancelled; extra night and meals.', 20, 3], ['HM-1001', 'Fence panels down after the storm.', 40, 4]]) {
      const { number } = await api('/claims', 'POST', { policy, incident, happened: back(ago) })
      if (!steps) continue
      for (const e of (await api('/claims/' + number)).evidence) await api('/evidence/' + e.id, 'POST', {})
      await api(`/claims/${number}/assess`, 'POST', { reserve: 90000 })
      if (steps > 1) { await api(`/claims/${number}/recommend`, 'POST', { loss: 84000, reason: 'Receipts match the loss described.' }); await api(`/claims/${number}/approve`, 'POST', {}) }
      if (steps > 3) await api(`/claims/${number}/settle`, 'POST', { reference: 'BACS 4471' })
    }
  },
  screens: [['Claims', '/', 'Rita Sandhu'], ['Policies', 'Policies', 'HM-1002'], ['Exposure', 'Exposure', 'Held in reserve']],
}
