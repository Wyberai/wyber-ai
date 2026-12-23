// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const back = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA')
    const a = await api('/fields/f1/sow', 'POST', { crop: 'Winter wheat', family: 'cereal', sown: back(300) })
    await api(`/crops/${a.id}/cost`, 'POST', { what: 'Seed and fertiliser', amount: 320000 })
    await api(`/crops/${a.id}/harvest`, 'POST', { date: back(40), tonnes: 49, price: 21000 })
    await api('/fields/f1/sow', 'POST', { crop: 'Field beans', family: 'legume', sown: back(30) })
    await api('/fields/f2/sow', 'POST', { crop: 'Maincrop potatoes', family: 'potato', sown: back(90) })
    await api('/fields/f3/sow', 'POST', { crop: 'Purple sprouting broccoli', family: 'brassica', sown: back(60) })
    for (const [fieldId, title] of [['f2', 'Earth up rows'], ['f3', 'Net against pigeons'], ['f1', 'Walk for weeds']]) await api('/tasks', 'POST', { fieldId, title, due: back(-3) })
  },
  screens: [['Fields', '/', 'River Field'], ['Jobs', 'Jobs', 'pigeons'], ['Seasons', 'Seasons', 'Winter wheat']],
}
