import Link from 'next/link'
import { PostShell } from '@/components/signal/PostShell'
import { getPost, postMetadata } from '@/lib/blog/meta'
import { ACTIONS } from '@/lib/dev-actions/registry'
import { LIMITS as SANDBOX, NETWORK_ALLOW, PROGRAMS } from '@/lib/sandbox/policy'
import { TESTS_AND_TERMINAL } from '@/lib/tech-facts'

const post = getPost('developer-mode-explained')
export const metadata = postMetadata(post)

const dataMap = ACTIONS.find(a => a.id === 'privacy-map')

export default function Page() {
  return (
    <PostShell
      post={post}
      dek="One switch in Settings. It changes what you see, not what you own. Here is what it adds, how you check what the AI changed, what the terminal can and cannot do, and the list of things that are still missing."
      cta={{
        title: 'Try it on a real project',
        body: 'Turn on Developer mode in Settings, open any project, and look at the code, the review bar after a build, and the project files.',
        href: '/signup',
        label: 'Start free',
        second: { href: '/docs/developers', label: 'Read the developer docs' },
      }}
    >
      <p>Most people who use WyberAi never need to see code. They describe an app, watch it get built and publish it. So the default screens use plain words and hide the technical parts. Developer mode is the other side of that: the same projects, with the parts a developer wants to see and touch.</p>
      <p>An AI writes a lot of code quickly, which makes the useful skill checking it: seeing what changed, deciding what stays, and undoing the rest. Most of what has been added since this post was first written is about that.</p>

      <h2>Where it is and what it does</h2>
      <p>Developer mode is a switch in Settings. It shows the code, GitHub and hosting, databases, connected services and keys. Turning it off hides them again and changes nothing in your projects. It is not a permission and it is not a plan: it only changes what is shown, and your choice is saved to your account.</p>
      <p>With it on, the editor adds the code editor, a terminal under it, and the GitHub &amp; hosting, Supabase, Database, Security, Connectors, Agent and Figma panels. Settings gains Models &amp; Credits, API Keys, Secrets, Integrations and GitHub tabs.</p>

      <h2>See what the AI changed before you keep it</h2>
      <p>After an AI build, a bar appears at the bottom of the preview. It says how many files changed and how many lines were added and removed, and has three buttons: Review, Keep all and Undo all. Review opens each changed file as old lines against new lines, and you can keep or undo one file at a time. A setting in that window opens the review by itself after every build.</p>
      <p>Your own edits get the same treatment. In the code editor, View changes shows what you changed against the last saved version, and Revert file or Revert all puts it back.</p>

      <h2>Search every file, and lock the ones that matter</h2>
      <p>The file list has a search box that looks inside every file and shows the lines that match. Each file also has a lock button. Locking a file adds it to a &ldquo;Never change these files&rdquo; list in your project knowledge, which the builder is told to follow. The editor also watches each build: if a locked file was changed anyway, it says so and offers to put the file back. A lock is an instruction to the builder and a check on its result, not a permission system, so keep reading the review bar.</p>

      <h2>A terminal in the editor</h2>
      <p>Under the code editor there is a terminal for running npm and your project&apos;s scripts. It starts on demand in a separate, short-lived machine and is limited on purpose:</p>
      <ul>
        <li>It runs one command at a time from a fixed list: {PROGRAMS.join(', ')}. There is no shell, so no pipes, chaining or redirects. Put anything like that in an npm script.</li>
        <li>It can reach only the package registries ({NETWORK_ALLOW.join(' and ')}). Nothing else on the internet, and none of your project&apos;s secrets.</li>
        <li>A session lasts {SANDBOX.sandboxMs / 60000} minutes and a single command can run for up to {SANDBOX.commandMs / 60000}. There is a daily allowance of 20 sessions and 200 commands.</li>
        <li>What a command changes does not go straight into your project. Up to {SANDBOX.files} changed files come back through the same review bar, so you keep or undo them. Package folders, build output, caches, <code>.env</code> files and pictures are left out. Running <code>npm install</code>, for example, brings back the updated <code>package-lock.json</code> and nothing else.</li>
      </ul>

      <h2>Problems, in plain words</h2>
      <p>In Insights, the Problems list shows what went wrong for your visitors in the last seven days, one sentence each, with a Fix it button and the details behind it. The first new error of the day also emails you, unless you have turned those emails off.</p>

      <h2>Snapshots of your data</h2>
      <p>If your project uses its own Supabase database, the Supabase panel has Data snapshots. Take a snapshot to save the rows of your tables; restore one and you first see a preview of what will change, and your data from just before is saved as a new snapshot so you can go back. You can also turn on a daily snapshot. An agent connected over MCP that runs a destructive SQL statement gets a snapshot taken first.</p>
      <p>A snapshot holds the rows of your tables, up to 100,000 rows per table and about 30 million characters of data in total. It does not replace Supabase&apos;s own point-in-time recovery, and the panel tells you whether your Supabase plan has it.</p>

      <h2>Work in your own editor</h2>
      <p>If you would rather edit on your own computer, download the command line tool from <a href="/wyber.mjs">wyberai.com/wyber.mjs</a>. It is one file for Node 18 or newer. With a key from Settings you list your projects, pull a project into a folder, change files in any editor, and push only the files you changed. A dry run shows what would go first, and it refuses a file that was changed in WyberAi after you pulled. It handles text files, so code and documents but not pictures. The docs have the exact commands.</p>

      <h2>What it builds with</h2>
      <p>Web apps, websites and SaaS are React 18 with Vite, TypeScript and Tailwind CSS. Mobile apps are React Native with Expo and TypeScript. You can download a web project as a ZIP, as a Next.js (TypeScript) project, or as one HTML file that opens in any browser. A website can also be downloaded as a WordPress theme or a Vue project.</p>
      <p>Every first build also comes with 23 project files, a build score, security notes and a launch checklist. They sit in the project, so they go with the ZIP and with a push to GitHub. <Link href="/blog/the-23-files-with-your-first-build">The next post</Link> walks through them.</p>

      <h2>GitHub and hosting</h2>
      <p>Connect GitHub and create a repository from the GitHub &amp; hosting panel. Repositories WyberAi creates are private. A push is one commit, and you can push to a branch, create a new branch, or send the change as a pull request. Each push also sends the 23 project files. Getting changes back shows what changed and brings them in after you tick them, and a restore point is saved in History first.</p>
      <p>To host the project yourself, save a Vercel token in the same panel, or in Settings, and press Deploy to my Vercel account. The project goes into your Vercel account, nothing is hosted by WyberAi and nothing is charged. The token is stored encrypted, only its last four characters are shown, and you can remove it any time. There is a Netlify connection next to it that sends the project as one static page. It is newer: we have tested Vercel end to end and have not yet tested Netlify the same way.</p>

      <h2>Use your own AI</h2>
      <p>If you would rather pay your AI company directly, save your own key in Settings and choose the model. App and website builds then cost 0 credits; pictures still cost 1 credit each. Claude is the one we have tested end to end. OpenAI, Gemini, DeepSeek, Mistral, xAI, Groq, OpenRouter, Amazon Bedrock and any OpenAI-compatible address are supported, but they are early and we have not tested them with real builds.</p>

      <h2>Checks you can run</h2>
      <p>The Actions panel has one-click jobs, each with its price shown before it runs: an attack on your live app from the outside, a secrets sweep, a dependency check, launch checks and more. One of them is the {dataMap?.label ?? 'Personal data map'} ({dataMap?.credits ?? 40} credits). It reads your code and schema files for forms, saved records and table columns that hold personal details, lists the outside services that can see your visitors, and says whether a privacy policy, a consent notice and a way to delete or export data exist. It saves a report in your project. It is a map to work from, not legal advice, and it reads your code, not what is in your database today.</p>

      <h2>What it does not do yet</h2>
      <ul>
        <li>No project in plain HTML, CSS and JavaScript, no native Swift or Kotlin, and Flutter only for phone apps built from our templates.</li>
        <li>A standard build has no server code of its own and keeps its data in the browser until you connect Supabase or WyberCloud.</li>
        <li>{TESTS_AND_TERMINAL}</li>
        <li>The terminal cannot reach anything but the package registries and cannot run a command that needs a shell. It is not a full computer.</li>
        <li>The AI&apos;s changes are applied as it builds, and you review them afterwards. You cannot hold a build back and approve it first, but Plan Mode lets you approve the plan before anything is built.</li>
        <li>The live preview loads packages from a public CDN, so a package that needs Node-only features may not run in the preview.</li>
        <li>No live editing together in the same file.</li>
      </ul>
      <p>If one of these is a dealbreaker, it is better to know now. The docs page keeps the same list and we update it when something changes.</p>
    </PostShell>
  )
}
