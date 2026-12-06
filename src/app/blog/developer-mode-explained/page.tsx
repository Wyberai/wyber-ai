import Link from 'next/link'
import { PostShell } from '@/components/signal/PostShell'
import { getPost, postMetadata } from '@/lib/blog/meta'

const post = getPost('developer-mode-explained')
export const metadata = postMetadata(post)

export default function Page() {
  return (
    <PostShell
      post={post}
      dek="One switch in Settings. It changes what you see, not what you own. Here is what it adds, what WyberAi builds with, and the list of things that are still missing."
      cta={{
        title: 'Try it on a real project',
        body: 'Turn on Developer mode in Settings, open any project, and look at the code and the project files.',
        href: '/signup',
        label: 'Start free',
        second: { href: '/docs/developers', label: 'Read the developer docs' },
      }}
    >
      <p>Most people who use WyberAi never need to see code. They describe an app, watch it get built and publish it. So the default screens use plain words and hide the technical parts. Developer mode is the other side of that: the same projects, with the parts a developer wants to see and touch.</p>

      <h2>Where it is and what it does</h2>
      <p>Developer mode is a switch in Settings. It shows the code, GitHub, databases, connected services and keys. Turning it off hides them again and changes nothing in your projects. It is not a permission and it is not a plan: it only changes what is shown, and your choice is saved to your account.</p>
      <p>With it on, the editor adds the code editor and the GitHub, Supabase, Database, Security, Connectors, Agent and Figma panels. Settings gains Models &amp; Credits, API Keys, Secrets, Integrations and GitHub tabs.</p>

      <h2>What it builds with</h2>
      <p>Web apps, websites and SaaS are React 18 with Vite, TypeScript and Tailwind CSS. Mobile apps are React Native with Expo and TypeScript. You can download a web project as a ZIP, as a Next.js (TypeScript) project, or as one HTML file that opens in any browser.</p>
      <p>Every first build also comes with 23 project files, a build score, security notes and a launch checklist. They sit in the project, so they go with the ZIP and with a push to GitHub. <Link href="/blog/the-23-files-with-your-first-build">The next post</Link> walks through them.</p>

      <h2>GitHub</h2>
      <p>Connect GitHub and create a repository from the panel. Repositories WyberAi creates are private. Each push also sends the 23 project files. Getting changes back shows what changed and brings them in after you tick them, and a restore point is saved in History first.</p>

      <h2>Use your own AI</h2>
      <p>If you would rather pay your AI company directly, save your own key in Settings and choose the model. App and website builds then cost 0 credits; pictures still cost 1 credit each. Claude is the one we have tested end to end. OpenAI, Gemini, DeepSeek, Mistral, xAI, Groq, OpenRouter, Amazon Bedrock and any OpenAI-compatible address are supported, but they are early and we have not tested them with real builds.</p>

      <h2>What it does not do yet</h2>
      <ul>
        <li>No project in plain HTML, CSS and JavaScript, Vue, WordPress, Flutter or native Swift or Kotlin.</li>
        <li>A standard build has no server code of its own and keeps its data in the browser until you connect Supabase or WyberCloud.</li>
        <li>No automated tests or CI are set up, and the editor has no terminal. Download the project or push it to GitHub to run your own.</li>
        <li>The live preview loads packages from a public CDN, so a package that needs Node-only features may not run in the preview.</li>
      </ul>
      <p>If one of these is a dealbreaker, it is better to know now. The docs page keeps the same list and we update it when something changes.</p>
    </PostShell>
  )
}
