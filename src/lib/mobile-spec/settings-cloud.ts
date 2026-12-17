// The Settings screen of an app that has an account: the "saved on this phone only" card becomes an account card with the sync state, and the
// delete section removes the account too. Built from the fixed Settings source by exact replacement, so the two can never drift apart silently
// (a marker that is not found throws, and the tests render every shape).

const swap = (src: string, from: string, to: string): string => {
  if (src.split(from).length !== 2) throw new Error('settings-cloud: marker not found: ' + from.slice(0, 60))
  return src.replace(from, () => to)
}

export function settingsCloud(src: string): string {
  const s = src.replace(/\r\n/g, '\n')
  let out = swap(s, "      <SectionLabel>Your data</SectionLabel>\n      <Card>\n        <Text accessibilityRole=\"header\" style={[T.body, { color: theme.text, fontWeight: '700' }]}>Saved on this phone only.</Text>\n        <Text style={[T.body, { color: theme.textSecondary, marginTop: S.sm }]}>Nothing is uploaded and there is no account. If you delete the app or clear its storage, your records go with it. Export a copy now and then.</Text>",
    "      <SectionLabel>Your account</SectionLabel>\n      <Card>\n        <Text accessibilityRole=\"header\" style={[T.body, { color: theme.text, fontWeight: '700' }]}>{cloud ? cloud.email : 'Signed in'}</Text>\n        <Text style={[T.body, { color: theme.textSecondary, marginTop: S.sm }]}>{cloud ? syncLine(cloud.status) : ''}</Text>")
  out = swap(out, "      <View style={{ marginTop: S.lg }}>\n        <Button label=\"Export my data\"",
    "      {cloud ? (\n        <View style={{ marginTop: S.lg }}>\n          <Button label=\"Sync now\" icon=\"check\" variant=\"secondary\" disabled={cloud.status === 'syncing'} onPress={() => { cloud.syncNow() }} />\n          <View style={{ height: S.sm }} />\n          <Button label=\"Sign out\" variant=\"ghost\" onPress={() => setLeaving(true)} />\n        </View>\n      ) : null}\n      <View style={{ marginTop: S.lg }}>\n        <Button label=\"Export my data\"")
  out = swap(out, "  const [typed, setTyped] = useState('')\n", "  const [typed, setTyped] = useState('')\n  const [leaving, setLeaving] = useState(false)\n  const cloud = api.cloud\n")
  out = swap(out, "export default function Settings(", "const syncLine = (s: string): string => (s === 'syncing' ? 'Saving to your account…' : s === 'synced' ? 'Saved to your account. It follows you to a new phone.' : s === 'offline' ? 'No connection. Changes are kept on this phone and are sent when it is back.' : 'Your records are saved to your account.')\n\nexport default function Settings(")
  out = swap(out, "      <SectionLabel>Delete</SectionLabel>\n      <Button label=\"Delete my data\"", "      <SectionLabel>Delete</SectionLabel>\n      <Button label=\"Delete my account and data\"")
  out = swap(out, "Erases every record and setting on this phone. This cannot be undone.", "Erases your account, every record in the cloud and everything on this phone. This cannot be undone.")
  out = swap(out, "<Sheet open={confirm} title=\"Delete my data\"", "<Sheet open={leaving} title=\"Sign out\" onClose={() => setLeaving(false)}>\n        <Text style={[T.body, { color: theme.text, marginBottom: S.lg }]}>Your records stay in your account. They are removed from this phone so the next person who uses it starts clean. Sign in again to get them back.</Text>\n        <Button label=\"Sign out\" onPress={() => { setLeaving(false); if (cloud) cloud.signOut() }} />\n      </Sheet>\n\n      <Sheet open={confirm} title=\"Delete my account and data\"")
  out = swap(out, "This erases everything saved on this phone. Export a copy first if you may need it. Type DELETE to confirm.", "This erases your account and every record, here and in the cloud. Export a copy first if you may need it. Type DELETE to confirm.")
  out = swap(out, "onPress={() => { setConfirm(false); api.wipe() }}", "onPress={() => { setConfirm(false); if (cloud) { cloud.deleteAccount().then(ok => { if (!ok) api.notify('Could not delete the account. Check the connection and try again.') }) } else api.wipe() }}")
  return out
}
