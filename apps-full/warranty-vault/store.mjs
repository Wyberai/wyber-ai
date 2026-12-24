// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const ago = (months, days = 0) => { const d = new Date(); d.setMonth(d.getMonth() - months); d.setDate(d.getDate() - days); return d.toLocaleDateString('en-CA') }
    for (const [name, serial, vendor, bought, months, price, holder] of [['Laptop 14"', 'LT-88213', 'Northbyte', ago(4), 36, 129900, 'Priya'], ['Coffee machine', 'CM-5521', 'Barista Supply', ago(11, 8), 12, 84900, 'Kitchen'], ['Laser printer', 'PR-0090', 'Office Depot', ago(8), 24, 32900, 'Front desk'], ['Cordless drill', 'DR-7710', 'Toolhouse', ago(30), 24, 18900, 'Workshop']]) await api('/products', 'POST', { name, serial, vendor, bought, months, price, holder })
    const { products } = await api('/products')
    await api(`/products/${products.find((p) => p.serial === 'PR-0090').id}/claim`, 'POST', { fault: 'Paper jams on every second page.' })
  },
  screens: [['Vault', '/', 'Coffee machine'], ['Claims', 'Claims', 'Paper jams']],
}
