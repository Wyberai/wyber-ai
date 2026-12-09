import { DocsPage, DocSection, Note } from '@/components/docs/DocsPage'

export const metadata = {
  title: 'Phone apps on the web — Docs',
  description: 'Publish a mobile app to its own address as an installable web app, and what does not work in a browser.',
}

const p = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, margin: '0 0 10px' } as const
const li = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, marginBottom: 6 } as const

export default function Page() {
  return (
    <DocsPage
      section="Mobile Apps"
      title="Phone apps on the web"
      intro="A mobile app you build here can also be published at its own web address, so people can open it from a link without an app store."
    >
      <DocSection title="How it works">
        <p style={p}>Publishing a mobile project gives it an address of the form <code>wyberai.com/app/your-app</code>. It is the same app you preview in the editor, running in the browser as an installable web app. Publishing uses the same flow and the same live-site limits as a web project.</p>
      </DocSection>

      <DocSection title="What does not work in a browser">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Features that only exist on a phone do nothing: the camera, push notifications and similar.</li>
          <li style={li}>The store version is still built with Expo. The web version does not replace it.</li>
          <li style={li}>Saved data stays in the visitor&apos;s browser unless you connect a backend.</li>
        </ul>
      </DocSection>

      <Note>This is the app as it runs in a browser. Test it on a real phone before you share the link widely.</Note>
    </DocsPage>
  )
}
