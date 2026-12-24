// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = new Date(), today = d.toLocaleDateString('en-CA'), first = today.slice(0, 8) + '01'
    for (const [client, fee, hours, mins] of [['Harbour Hotels', 300000, 30, 1380], ['Juniper Foods', 180000, 18, 1200], ['Northpier Logistics', 450000, 45, 600], ['Quill & Co', 120000, 12, 410]]) {
      const { id } = await api('/retainers', 'POST', { client, fee, hours, overRate: 12000, rollover: 25, start: first })
      await api('/logs', 'POST', { retainerId: id, minutes: mins, task: 'Campaign work', date: today })
    }
  },
  screens: [['Retainers', '/', 'Harbour Hotels'], ['Billing', 'Billing', 'Monthly retainers']],
}
