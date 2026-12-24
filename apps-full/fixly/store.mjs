// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, trade, what] of [['Ada Flint', 'plumbing', 'Kitchen tap drips all night'], ['Ben Oak', 'electrics', 'Two new sockets in the study'], ['Cy Reed', 'carpentry', 'Gate has dropped and will not latch'], ['Dot Lane', 'painting', 'Hall and stairs need a coat'], ['Eve Marsh', 'odd jobs', 'Put up three shelves']]) await api('/public/request', 'POST', { name, trade, what, phone: '555 0100', address: '8 Orchard Way', email: name.split(' ')[0].toLowerCase() + '@example.test' })
    const d = await api('/jobs')
    const by = (n) => d.jobs.find((j) => j.name === n)
    for (const [n, amount] of [['Ben Oak', 18000], ['Cy Reed', 9500], ['Dot Lane', 42000]]) await api(`/jobs/${by(n).id}/quote`, 'POST', { amount, note: 'Labour and fixings' })
  },
  screens: [['Ask for a quote', '/?ask', 'written price'], ['Jobs', '/', 'Gate has dropped']],
}
