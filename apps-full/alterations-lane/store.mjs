// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/bench')
    const by = (n) => d.services.find((s) => s.name.startsWith(n)).id
    for (const [i, [name, garments]] of [['Owen Pryce', [{ item: 'Grey suit trousers', note: 'pins at 3 cm', services: [by('Hem'), by('Take in')] }]], ['Lara Kim', [{ item: 'Green parka', services: [by('Replace')] }, { item: 'Jeans', services: [by('Patch')] }]], ['Sofia Reyes', [{ item: 'Wedding dress', note: 'wearing 4 cm heels', services: [by('Wedding')] }]]].entries()) await api('/tickets', 'POST', { name, email: `a${i}@example.test`, phone: '555 13' + i, deposit: i === 2 ? 4750 : 0, garments })
  },
  screens: [['Prices', '/?prices', 'Hems, zips and fit fixes'], ['Bench', '/', 'Owen Pryce']],
}
