'use client'
import { BrandMark } from './BrandMark'

// Kept for the connectors page: the old emoji/colour props are accepted but no longer drawn (the mark, the CDN logo or a monogram is).
export function ConnectorLogo({ slug, name, size = 32 }: { slug?: string; emoji?: string; color?: string; name: string; size?: number }) {
  return <BrandMark slug={slug} name={name} size={size} />
}
