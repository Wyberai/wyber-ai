// Helpers the pieces share. Prefixed More so they can never clash with the kit's own names. Not shown in the gallery.
export const SHARED_SOURCE = String.raw`
function MoreWrap({ children, className, id }: { children?: React.ReactNode; className?: string; id?: string }) {
  return <section id={id} className={cn('mx-auto w-full max-w-[1200px] px-5 py-16 sm:px-8 md:py-24', className)}>{children}</section>
}

function MoreHead({ eyebrow, title, description, center, className }: { eyebrow?: string; title?: string; description?: string; center?: boolean; className?: string }) {
  if (!title && !description && !eyebrow) return null
  return (
    <div className={cn('max-w-2xl', center && 'mx-auto text-center', className)}>
      {eyebrow && <p className="mb-4 font-mono text-xs text-muted-foreground">{eyebrow}</p>}
      {title && <h2 className="font-display text-3xl leading-tight tracking-tight text-foreground md:text-5xl">{title}</h2>}
      {description && <p className="mt-4 text-base leading-relaxed text-muted-foreground md:text-lg">{description}</p>}
    </div>
  )
}

const moreInitials = (name: string) => name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
`
