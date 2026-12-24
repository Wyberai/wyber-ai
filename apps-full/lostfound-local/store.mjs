// Sample activity and screens for the store pictures.
const screens = [['Posts', '/', 'public board'], ['Mail', 'Mail✉', 'Messages'], ['Board', '/?board', 'I lost something']]
export default {
  async demo(api) {
    for (const [kind, what, category, colour, area] of [['lost', 'Bunch of keys with a red fob', 'keys', 'red', 'Market Square'], ['found', 'Keys on a red tag', 'keys', 'red', 'Market Square'], ['found', 'Child’s knitted rabbit', 'toy', 'grey', 'Station Road'], ['lost', 'Tortoiseshell glasses', 'glasses', 'brown', 'Library']]) await api('/public/report', 'POST', { kind, what, category, colour, area, secret: 'sample detail', email: `${category}-${kind}@example.com` })
  },
  screens,
}
