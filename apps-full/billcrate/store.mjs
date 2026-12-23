// Sample activity and screens for the store pictures.
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
export default {
  async demo(api) {
    const make = async (clientId, description, quantity, price, days) => (await api('/invoices', 'POST', { clientId, due: day(days), discount: 0, lines: [{ description, quantity, price, taxRate: 10 }] })).id
    for (const [client, what, qty, price, days, paid] of [['c1', 'Fitted shelving', 3, 42000, 14, true], ['c2', 'Oak counter', 1, 185000, 14, false], ['c1', 'Door repairs', 4, 9500, 7, false], ['c2', 'Window seat', 1, 64000, 21, true]]) {
      const id = await make(client, what, qty, price, days)
      const sent = await api(`/invoices/${id}/send`, 'POST', {})
      if (paid) await api(`/invoices/${id}/payments`, 'POST', { amount: sent?.total ?? Math.round(qty * price * 1.1), method: 'Bank transfer' })
    }
    for (const [supplier, category, amount] of [['Timber Yard', 'Materials', 38000], ['Fuel stop', 'Travel', 6400], ['Tool hire', 'Equipment', 12500]]) await api('/expenses', 'POST', { supplier, category, amount })
  },
  screens: [['Invoices', '/', 'INV-'], ['Reports', 'Reports', 'Owed to you'], ['Clients', 'Clients', 'Harper']],
}
