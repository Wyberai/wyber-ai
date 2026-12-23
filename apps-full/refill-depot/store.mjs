// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/public/join', 'POST', { name: 'Robin Hale', email: 'r@example.test' })
    const d = await api('/counter')
    const by = (n) => d.goods.find((g) => g.name.startsWith(n)).id
    await api('/intake', 'POST', { goods: by('Red'), grams: 8000, batch: 'L22', best_before: '2030-01-01', supplier: 'Field Co-op' })
    await api('/sales', 'POST', { method: 'card', member: 'r@example.test', lines: [{ goods: by('Porridge'), jar: 'J101', tare: 410, gross: 1410 }, { goods: by('Olive'), jar: 'J102', tare: 320, gross: 820 }] })
    await api('/sales', 'POST', { method: 'cash', lines: [{ goods: by('Roasted'), tare: 0, gross: 250 }] })
  },
  screens: [['Bins', '/?bins', 'Bring a jar'], ['Scale', '/', 'Scale'], ['Deliveries', 'Bins', 'Field Co-op']],
}
