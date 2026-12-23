// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const add = (code, part, tonnage, every, shots) => api('/moulds', 'POST', { code, part, customer: 'Hartwell Ltd', cavities: 4, tonnage, every, life: 1000000, shots, rack: 'B2' })
    await add('MT-101', 'Bottle cap 38 mm', 80, 50000, 410000); await add('MT-114', 'Crate corner', 160, 30000, 120000); await add('MT-130', 'Lid, 2 litre', 250, 40000, 0); await add('MT-142', 'Cable clip', 80, 20000, 5000)
    await api('/moulds/MT-101/mount', 'POST', { press: 'IM-80' }); await api('/moulds/MT-101/run', 'POST', { shots: 31000, scrap: 900 })
    await api('/moulds/MT-114/mount', 'POST', { press: 'IM-160' }); await api('/moulds/MT-114/run', 'POST', { shots: 31500, scrap: 400 })
  },
  screens: [['Shop floor', '/', 'MT-101']],
}
