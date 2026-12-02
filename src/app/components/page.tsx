import type { Metadata } from 'next'
import ComponentsClient from './components-client'

export const metadata: Metadata = {
  title: 'Design options for your site | WyberAi',
  description: 'See every page design WyberAi can build with, running live: headers, heroes, feature sections, FAQs, contact blocks and footers. Browsing is free.',
}

export default function ComponentsPage() {
  return <ComponentsClient />
}
