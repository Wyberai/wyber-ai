// New WyberCloud databases are paused (1 Dec 2026). Each one is its own billed Google Cloud SQL server, creation takes no
// credits, and 30 of 31 records were still marked "provisioning", so no more are started until the existing ones have been
// checked. Existing databases are not touched: only creation is refused.
//
// To allow creation again set NEXT_PUBLIC_WYBERCLOUD_CREATE=on and redeploy. It is NEXT_PUBLIC_ so the server route and
// the screens read the same switch.

export const wyberCloudCreationPaused = (): boolean => process.env.NEXT_PUBLIC_WYBERCLOUD_CREATE !== 'on'

export const WYBERCLOUD_PAUSED_MESSAGE =
  'New WyberCloud databases are paused for now. Databases that are already set up are not affected. You can connect your own Supabase account instead.'
