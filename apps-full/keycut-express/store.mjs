// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/keys')
    const by = (c) => d.keys.find((k) => k.code === c).id
    for (const [i, [name, blank, code, proof]] of [['Ruth Amadi', 'FR-100', '41827', ''], ['Callum Day', 'PL-22', 'K204', ''], ['Noor Haddad', 'SEC-7', 'QX7T91BB', 'CARD-55821']].entries()) await api('/public/order', 'POST', { blank: by(blank), key_code: code, qty: 1 + i, proof, name, email: `k${i}@example.test`, address: `${i + 5} Foundry Street` })
  },
  screens: [['Order', '/?keys', 'Copies posted tomorrow'], ['Bench', '/', 'Ruth Amadi'], ['Blanks', 'Blanks', 'SEC-7']],
}
