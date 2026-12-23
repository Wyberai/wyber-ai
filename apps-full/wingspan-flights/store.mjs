// Sample activity and screens for the store pictures. Registrations are made up.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    for (const [back, dep, arr, off, on, ldg] of [[20, 'EGTK', 'EGBJ', '09:10', '10:05', 2], [11, 'EGBJ', 'EGTK', '14:00', '14:50', 1], [3, 'EGTK', 'EGTK', '17:20', '18:35', 4]]) await api('/flights', 'POST', { date: day(back), reg: 'G-DEMO', type: 'C152', dep, arr, off, on, day_ldg: ldg })
  },
  screens: [['Logbook', '/', 'EGBJ'], ['Log', 'Log➕', 'Log a flight'], ['Sign', 'Sign✒️', 'Download my logbook']],
}
