// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [species, place, how, count] of [['Kingfisher', 'Mill pond', 'seen', 1], ['Curlew', 'Salt marsh', 'heard', 1], ['Lapwing', 'Low fields', 'seen', 34], ['Barn owl', 'Lane end', 'seen', 1], ['Grey heron', 'Mill pond', 'seen', 2]]) await api('/sightings', 'POST', { species, place, how, count, sensitive: species === 'Barn owl' })
  },
  screens: [['Record', '/', 'What did you see'], ['Latest', 'Latest🪶', 'Kingfisher'], ['Lists', 'Lists📔', 'Life list']],
}
