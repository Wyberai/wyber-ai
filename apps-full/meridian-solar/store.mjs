// Sample activity and screens for the store pictures. Homes are made up.
export default {
  async demo(api) {
    for (const [i, name, address, facing, shade] of [[0, 'E. Varga', '9 Tallow Street', 'South', 'None'], [1, 'S. Idris', '27 Fell View', 'East', 'A little']]) {
      const f = await api('/public/firm')
      await api('/public/homes', 'POST', { survey: f.surveys[i], name, address, facing, shade, pitch: 35, panels: 12, phone: '07000 000000', email: `h${i}@example.test` })
    }
  },
  screens: [['Site', '/', 'really do'], ['Surveys', '/?admin', 'Tallow Street'], ['Installs', 'Installs', 'No installs yet']],
}
