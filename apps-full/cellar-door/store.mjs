// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, grower, vintage, style, grape, note, price, stock, allocation] of [['Les Galets', 'Roux', 2023, 'red', 'Gamnay', 'Crunchy and cool. Chill it for ten minutes.', 2200, 36, 0], ['Salt Flat', 'Vega', 2024, 'white', 'Albariño', 'Sea air and lemon pith.', 1900, 48, 0], ['Amber Hour', 'Kos', 2022, 'orange', 'Rkatsiteli', 'Dried apricot, proper grip.', 2600, 10, 0], ['Old Vines', 'Moreau', 2019, 'red', 'Syrah', 'Forty cases made. We got two.', 5400, 24, 2]]) await api('/wines', 'POST', { name, grower, vintage, style, grape, note, pourer: 'Jo', goes_with: style === 'white' ? 'oysters' : 'lamb', price, stock, allocation })
    for (const [i, name] of ['Ines Moll', 'Rafael Dunn'].entries()) await api('/public/join', 'POST', { name, email: `w${i}@example.test`, born: '1985-04-02', bottles: 3, style: 'any' })
    await api('/club', 'POST', {})
    const w = await api('/public/wines')
    await api('/public/order', 'POST', { name: 'Tess Amory', email: 't@example.test', born: '1990-01-01', lines: { [w.wines.find((x) => x.name === 'Salt Flat').id]: 6 } })
  },
  screens: [['Wine list', '/?wines', 'Salt Flat'], ['Orders', '/', 'Tess Amory']],
}
