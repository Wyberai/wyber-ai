import type { CSSProperties } from 'react'

/** Text that fills in word by word as it scrolls through the viewport (a view-timeline animation on each word; no script). Fully visible without scroll-driven animation or with reduced motion. */
export function ScrollWords({ text, as: Tag = 'p', className = '' }: { text: string; as?: 'p' | 'h2' | 'blockquote'; className?: string }) {
  const words = text.split(' ')
  return (
    <Tag className={`rf-fillwords ${className}`}>
      {words.map((w, i) => <span key={i} style={{ '--w': i / Math.max(1, words.length - 1) } as CSSProperties}>{w}{i < words.length - 1 ? ' ' : ''}</span>)}
    </Tag>
  )
}
