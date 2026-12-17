import type { Metadata } from 'next'
import { Confirmed } from './Confirmed'

// Where a sign-up email's link lands for an app that is not published yet. The person reading it is the app owner's own
// user, so the page carries no name of ours.
export const metadata: Metadata = { title: { absolute: 'Email confirmed' }, robots: { index: false, follow: false } }

export default function Page() {
  return <Confirmed />
}
