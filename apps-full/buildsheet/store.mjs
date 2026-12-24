// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const add = (number, name, kind, cost = 0, supplier = '') => api('/parts', 'POST', { number, name, kind, cost, supplier })
    await add('SENSOR-100', 'Soil sensor, complete', 'assembly'); await add('PCB-200', 'Main board, assembled', 'assembly')
    for (const [n, name, c, s] of [['ENC-01', 'Enclosure', 410, 'Molded Co'], ['SCR-M3', 'Screw M3', 3, 'Fixings Ltd'], ['MCU-32', 'Microcontroller', 265, 'Chipline'], ['CAP-10U', 'Capacitor 10µF', 4, 'Chipline'], ['BAT-AA', 'AA cell', 45, 'Cellco']]) { await add(n, name, 'part', c, s); await api(`/parts/${n}/approve`, 'POST', {}) }
    const line = (p, child, qty, ref = '') => api(`/parts/${p}/line`, 'POST', { child, qty, ref })
    await line('PCB-200', 'MCU-32', 1, 'U1'); await line('PCB-200', 'CAP-10U', 6, 'C1-C6')
    await line('SENSOR-100', 'PCB-200', 1); await line('SENSOR-100', 'ENC-01', 1); await line('SENSOR-100', 'SCR-M3', 4); await line('SENSOR-100', 'BAT-AA', 2)
    await api('/parts/SENSOR-100/release', 'POST', { note: 'First production release' })
    await line('SENSOR-100', 'SCR-M3', 6)
  },
  screens: [['Parts', '/', 'SENSOR-100']],
}
