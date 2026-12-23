// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [type, applicant, address, proposal, steps] of [['EXT', 'R. Castillo', '14 Alder Lane', 'Single storey rear extension.', 3], ['SIGN', 'Bean There', '2 Market Square', 'Painted timber fascia sign.', 2], ['EVT', 'Eastbrook Runners', 'High Street', 'Sunday 10k road closure.', 1], ['EXT', 'J. Whitfield', '7 Orchard Rise', 'Loft conversion with rear dormer.', 0]]) {
      const { number } = await api('/permits', 'POST', { type, applicant, address, proposal, email: 'applicant@example.test' })
      if (!steps) continue
      for (const d of (await api('/permits/' + number)).documents) await api('/documents/' + d.id, 'POST', { link: 'https://example.test/plan.pdf' })
      await api(`/permits/${number}/validate`, 'POST', {})
      if (steps === 3) await api(`/permits/${number}/consult`, 'POST', {})
      if (steps === 2) await api(`/permits/${number}/decide`, 'POST', { decision: 'granted', conditions: 'No internal illumination.' })
    }
  },
  screens: [['Applications', '/', 'Alder Lane'], ['Permit types', 'Permit types', 'House extension'], ['Public register', '/?register', 'Market Square']],
}
