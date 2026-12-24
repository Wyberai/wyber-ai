// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, address, service, open] of [[0, 'Priya Nair', '41 Station Road', 'Misted unit swap', false], [1, 'The Book Nook', '7 High Street', 'Shopfront pane', true]]) await api('/public/calls', 'POST', { name, address, service, open, broken: 'Crack right across after last night.', phone: '07000 000000', email: `c${i}@example.test` })
  },
  screens: [['Site', '/', 'Boarded today'], ['Call outs', '/?admin', 'Station Road']],
}
