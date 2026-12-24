import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { findApp, fullApp, KIND_LABEL } from '@/lib/app-store/compose'
import { APP_STORE_PRICE } from '@/lib/app-store/purchase'
import Detail from './detail'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const app = findApp((await params).slug)
  return { title: app ? `${app.name} | WyberAi` : 'App not found', description: app?.tagline }
}

export default async function Page({ params }: Props) {
  const app = findApp((await params).slug)
  if (!app) notFound()
  const full = fullApp(app.slug)
  const site = app.kind === 'website'
  const features = full
    ? full.features
    : site
    ? ['Animated landing page', `${app.plural} with a request form`, 'Private page listing requests', 'Runs on your own computer or host']
    : [`${app.plural} with ${app.stages.join(', ').toLowerCase()}`, app.kind === 'saas' ? 'Board, table and more views, search, CSV' : app.kind === 'mobile' ? 'Swipe, tabs and progress screens' : 'Basket, checkout and a staff queue', 'Owner sign-in and a database in the download', 'API, webhooks and MCP in the download']
  return <Detail app={{ slug: app.slug, name: app.name, tagline: app.tagline, kind: app.kind, label: KIND_LABEL[app.kind] }} features={features} full={full && { shots: full.shots, missing: full.missing }} price={APP_STORE_PRICE} />
}
