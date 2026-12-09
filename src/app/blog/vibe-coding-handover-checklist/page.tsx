import Link from 'next/link'
import { PostShell } from '@/components/signal/PostShell'
import { getPost, postMetadata } from '@/lib/blog/meta'
import { FAQS, INTRO, ITEMS, LIMITS, SNAPSHOT, WYBER } from '@/lib/blog/vibe-coding-handover-copy'

const post = getPost('vibe-coding-handover-checklist')
export const metadata = postMetadata(post)

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQS.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
}

export default function Page() {
  return (
    <PostShell
      post={post}
      dek="Ten things to get from your AI builder before a developer, a teammate or an AI coding tool takes over your app."
      cta={{
        title: 'Get the handover with the first build',
        body: 'Turn on Developer mode in Settings and every project comes with the files in this checklist.',
        href: '/signup',
        label: 'Start free',
        second: { href: '/docs/developers/project-files', label: 'See the project files' },
      }}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      {INTRO.map(t => <p key={t}>{t}</p>)}

      <h2>Why an export is not a handover</h2>
      {SNAPSHOT.map(t => <p key={t}>{t}</p>)}

      <h2>The vibe coding handover checklist</h2>
      <ol>
        {ITEMS.map(i => (
          <li key={i.title}>
            <strong>{i.title}.</strong> {i.why} <em>In WyberAi:</em> {i.wyber}
          </li>
        ))}
      </ol>
      <p>For the security step, the <a href="https://cloudsecurityalliance.org/articles/secure-vibe-coding-guide" rel="noopener">Cloud Security Alliance secure vibe coding guide</a> is a good outside reference.</p>

      <h2>How WyberAi hands this over</h2>
      {WYBER.map(t => <p key={t}>{t}</p>)}
      <p>
        The details are in the <Link href="/docs/developers/project-files">project files guide</Link> and the <Link href="/docs/developers">developer docs</Link>.
        {' '}For a walk through Developer mode, read <Link href="/blog/developer-mode-explained">Developer mode, explained</Link>.
      </p>

      <h2>What it does not do yet</h2>
      <ul>{LIMITS.map(t => <li key={t}>{t}</li>)}</ul>

      <h2>Questions people ask</h2>
      {FAQS.map(f => (
        <div key={f.q}>
          <h3>{f.q}</h3>
          <p>{f.a}</p>
        </div>
      ))}
    </PostShell>
  )
}
