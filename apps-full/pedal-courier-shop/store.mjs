// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [i, [name, to]] of [['Noor Haddad', 'University'], ['Pavel Sorin', 'Hillside'], ['June Okafor', 'Docks']].entries()) await api('/public/send', 'POST', { from_zone: 'Centre', from_addr: '1 Sample Square', to_zone: to, to_addr: '9 Sample Road', to_name: 'Reception', kg: 2 + i * 5, speed: ['standard', 'express', 'direct'][i], name, email: `p${i}@example.test` })
    const d = await api('/dispatch')
    await api(`/runs/${d.runs[0].id}/assign`, 'POST', { rider: d.riders.find((r) => r.cargo).id })
  },
  screens: [['Send', '/?send', 'Send across town by bike'], ['Dispatch', '/', 'Noor Haddad'], ['Riders', 'Riders', 'Delivered today']],
}
