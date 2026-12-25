// The Wyber UI kit for the new web stack: the same components with the same names and props (so the build prompt does not change), with
// the ones that open, focus or drag rebuilt on accessible libraries. Nothing is portalled: they render where they are used, so an
// app's theme class on a wrapper still applies to them.

import { WYBER_UI_KIT_SOURCE } from '../wyber-ui-kit'

const IMPORTS = String.raw`import { Accordion as RAccordion, AlertDialog as RAlert, Dialog as RDialog, DropdownMenu as RMenu, Switch as RSwitch, Tabs as RTabs, Toast as RToast, Tooltip as RTooltip } from 'radix-ui'
import { Command as Cmdk } from 'cmdk'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
`

const REPLACEMENTS: Record<string, string> = {
  Switch: String.raw`export function Switch({ checked, onChange, className }: { checked: boolean; onChange: (next: boolean) => void; className?: string }) {
  return (
    <RSwitch.Root
      checked={checked}
      onCheckedChange={onChange}
      className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', checked ? 'bg-primary' : 'bg-muted', className)}
    >
      <RSwitch.Thumb className={cn('block h-5 w-5 transform rounded-full bg-background shadow transition-transform', checked ? 'translate-x-[22px]' : 'translate-x-0.5')} />
    </RSwitch.Root>
  )
}
`,
  Tabs: String.raw`export function Tabs({ tabs, active, onChange, className }: {
  tabs: { id: string; label: string }[]; active: string; onChange: (id: string) => void; className?: string
}) {
  const idRef = useRef('tabs-' + Math.random().toString(36).slice(2))
  return (
    <RTabs.Root value={active} onValueChange={onChange} activationMode="manual">
      <RTabs.List className={cn('inline-flex items-center gap-1 rounded-lg bg-muted p-1', className)}>
        {tabs.map(t => (
          <RTabs.Trigger
            key={t.id}
            value={t.id}
            aria-controls={undefined}
            className={cn('relative rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', active === t.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            {active === t.id && (
              <motion.span layoutId={idRef.current} transition={springFast} className="absolute inset-0 rounded-md bg-background shadow-sm" />
            )}
            <span className="relative z-10">{t.label}</span>
          </RTabs.Trigger>
        ))}
      </RTabs.List>
    </RTabs.Root>
  )
}
`,
  Dialog: String.raw`export function Dialog({ open, onClose, title, children, className }: {
  open: boolean; onClose: () => void; title?: string; children?: React.ReactNode; className?: string
}) {
  return (
    <RDialog.Root open={open} onOpenChange={next => { if (!next) onClose() }}>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <RDialog.Overlay className="absolute inset-0 bg-foreground/25 backdrop-blur-sm animate-fade-in" />
          <RDialog.Content
            aria-describedby={undefined}
            className={cn('relative max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-popover p-6 text-popover-foreground shadow-2xl animate-scale-in', className)}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <RDialog.Title className={title ? 'font-display text-lg font-semibold tracking-tight' : 'sr-only'}>{title || 'Dialog'}</RDialog.Title>
              <RDialog.Close aria-label="Close" className="ml-auto rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                <X size={18} />
              </RDialog.Close>
            </div>
            {children}
          </RDialog.Content>
        </div>
      )}
    </RDialog.Root>
  )
}
`,
  Accordion: String.raw`export function Accordion({ items, className }: {
  items: { title: string; content: React.ReactNode }[]; className?: string
}) {
  return (
    <RAccordion.Root type="single" collapsible defaultValue="0" className={cn('divide-y divide-border rounded-xl border border-border bg-card', className)}>
      {items.map((item, i) => (
        <RAccordion.Item key={i} value={String(i)}>
          <RAccordion.Header>
            <RAccordion.Trigger className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent/50">
              {item.title}
              <ChevronDown size={16} className="shrink-0 text-muted-foreground transition-transform duration-300 group-data-[state=open]:rotate-180" />
            </RAccordion.Trigger>
          </RAccordion.Header>
          <RAccordion.Content className="overflow-hidden data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up">
            <div className="px-5 pb-4 text-sm leading-relaxed text-muted-foreground">{item.content}</div>
          </RAccordion.Content>
        </RAccordion.Item>
      ))}
    </RAccordion.Root>
  )
}
`,
  CommandPalette: String.raw`export function CommandPalette({
  open,
  onClose,
  items,
  placeholder = 'Type a command or search…',
  emptyMessage = 'No results found.',
  className,
}: {
  open: boolean
  onClose: () => void
  items: CommandPaletteItem[]
  placeholder?: string
  emptyMessage?: string
  className?: string
}) {
  const [query, setQuery] = useState('')
  useEffect(() => { if (open) setQuery('') }, [open])
  const q = query.trim().toLowerCase()
  const groups = new Map<string, CommandPaletteItem[]>()
  for (const it of items) {
    if (q && !(it.label + ' ' + (it.keywords || '')).toLowerCase().includes(q)) continue
    const key = it.group || ''
    groups.set(key, [...(groups.get(key) || []), it])
  }
  return (
    <RDialog.Root open={open} onOpenChange={next => { if (!next) onClose() }}>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh]">
          <RDialog.Overlay className="absolute inset-0 bg-background/80 backdrop-blur-sm animate-fade-in" />
          <RDialog.Content
            aria-describedby={undefined}
            className={cn('relative z-10 w-full max-w-lg overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl animate-scale-in', className)}
          >
            <RDialog.Title className="sr-only">Command menu</RDialog.Title>
            <Cmdk shouldFilter={false} label="Command menu">
              <div className="flex items-center gap-2 border-b border-border px-4">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                <Cmdk.Input value={query} onValueChange={setQuery} placeholder={placeholder} className="w-full bg-transparent py-3 text-sm text-foreground outline-none placeholder:text-muted-foreground" />
                <kbd className="shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">esc</kbd>
              </div>
              <Cmdk.List className="max-h-80 overflow-y-auto p-2">
                <Cmdk.Empty className="px-3 py-8 text-center text-sm text-muted-foreground">{emptyMessage}</Cmdk.Empty>
                {Array.from(groups.entries()).map(([group, groupItems]) => (
                  <Cmdk.Group
                    key={group || 'ungrouped'}
                    heading={group ? <div className="px-3 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">{group}</div> : undefined}
                    className="mb-1 last:mb-0"
                  >
                    {groupItems.map(item => (
                      <Cmdk.Item
                        key={item.id}
                        value={item.id}
                        onSelect={() => { item.onSelect?.(); onClose() }}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-foreground transition-colors data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                      >
                        {item.icon && <span className="text-muted-foreground">{item.icon}</span>}
                        <span className="flex-1">{item.label}</span>
                        {item.shortcut && <span className="font-mono text-[10px] text-muted-foreground">{item.shortcut}</span>}
                      </Cmdk.Item>
                    ))}
                  </Cmdk.Group>
                ))}
              </Cmdk.List>
            </Cmdk>
          </RDialog.Content>
        </div>
      )}
    </RDialog.Root>
  )
}
`,
  Drawer: String.raw`export function Drawer({ open, onClose, title, children, side = 'right', className }: {
  open: boolean; onClose: () => void; title?: string; children?: React.ReactNode; side?: 'left' | 'right'; className?: string
}) {
  return (
    <RDialog.Root open={open} onOpenChange={next => { if (!next) onClose() }}>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex">
            <RDialog.Overlay forceMount asChild>
              <motion.div className="absolute inset-0 bg-background/80 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </RDialog.Overlay>
            <RDialog.Content forceMount asChild aria-describedby={undefined}>
              <motion.div
                className={cn('relative flex h-full w-full max-w-sm flex-col bg-card p-6 text-card-foreground shadow-2xl', side === 'right' ? 'ml-auto border-l border-border' : 'mr-auto border-r border-border', className)}
                initial={{ x: side === 'right' ? '100%' : '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: side === 'right' ? '100%' : '-100%' }}
                transition={springFast}
              >
                <div className="mb-4 flex items-center justify-between">
                  <RDialog.Title className={title ? 'text-lg font-semibold text-foreground' : 'sr-only'}>{title || 'Panel'}</RDialog.Title>
                  <RDialog.Close className="ml-auto rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" aria-label="Close">
                    <X className="h-4 w-4" />
                  </RDialog.Close>
                </div>
                <div className="flex-1 overflow-y-auto">{children}</div>
              </motion.div>
            </RDialog.Content>
          </div>
        )}
      </AnimatePresence>
    </RDialog.Root>
  )
}
`,
  ConfirmModal: String.raw`export function ConfirmModal({
  open, onClose, onConfirm, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel',
  variant = 'default', loading = false, className,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'default' | 'destructive'
  loading?: boolean
  className?: string
}) {
  const Icon = variant === 'destructive' ? AlertTriangle : Info
  return (
    <RAlert.Root open={open} onOpenChange={next => { if (!next && !loading) onClose() }}>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <RAlert.Overlay className="absolute inset-0 bg-background/80 backdrop-blur-sm animate-fade-in" onClick={() => { if (!loading) onClose() }} />
          <RAlert.Content
            {...(description ? {} : { 'aria-describedby': undefined })}
            className={cn('relative w-full max-w-sm rounded-xl border border-border bg-card p-6 text-card-foreground shadow-2xl animate-scale-in', className)}
          >
            <div className={cn('flex h-11 w-11 items-center justify-center rounded-full', variant === 'destructive' ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary')}>
              <Icon className="h-5 w-5" />
            </div>
            <RAlert.Title className="mt-4 text-base font-semibold text-foreground">{title}</RAlert.Title>
            {description && <RAlert.Description className="mt-1.5 text-sm text-muted-foreground">{description}</RAlert.Description>}
            <div className="mt-6 flex justify-end gap-2">
              <RAlert.Cancel disabled={loading} className="rounded-md border border-border bg-transparent px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50">
                {cancelLabel}
              </RAlert.Cancel>
              <button
                type="button"
                onClick={onConfirm}
                disabled={loading}
                className={cn('inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-medium shadow-sm disabled:opacity-60', variant === 'destructive' ? 'bg-destructive text-destructive-foreground' : 'bg-primary text-primary-foreground')}
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {confirmLabel}
              </button>
            </div>
          </RAlert.Content>
        </div>
      )}
    </RAlert.Root>
  )
}
`,
  Tooltip: String.raw`export function Tooltip({ content, children, side = 'top', delay = 300, className }: {
  content: React.ReactNode; children: React.ReactNode; side?: 'top' | 'bottom' | 'left' | 'right'; delay?: number; className?: string
}) {
  return (
    <RTooltip.Provider delayDuration={delay}>
      <RTooltip.Root>
        <RTooltip.Trigger asChild><span className="inline-flex">{children}</span></RTooltip.Trigger>
        <RTooltip.Content side={side} sideOffset={8} className={cn('z-50 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-lg animate-scale-in', className)}>
          {content}
        </RTooltip.Content>
      </RTooltip.Root>
    </RTooltip.Provider>
  )
}
`,
  PopoverMenu: String.raw`export function PopoverMenu({ trigger, items, align = 'start', className }: {
  trigger: React.ReactNode
  items: { label: string; onClick?: () => void; icon?: React.ReactNode; destructive?: boolean; disabled?: boolean }[]
  align?: 'start' | 'end'
  className?: string
}) {
  return (
    <RMenu.Root modal={false}>
      <RMenu.Trigger asChild><span className="inline-flex">{trigger}</span></RMenu.Trigger>
      <RMenu.Content align={align} sideOffset={8} className={cn('z-50 w-56 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-2xl backdrop-blur-md animate-scale-in', className)}>
        {items.map((item, i) => (
          <RMenu.Item
            key={i}
            disabled={item.disabled}
            onSelect={() => { if (item.onClick) item.onClick() }}
            className={cn('flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none transition-colors data-[disabled]:opacity-40', item.destructive ? 'text-destructive data-[highlighted]:bg-destructive/10' : 'text-popover-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground')}
          >
            {item.icon}
            {item.label}
          </RMenu.Item>
        ))}
      </RMenu.Content>
    </RMenu.Root>
  )
}
`,
  ToastStack: String.raw`export function ToastStack({ toasts, onDismiss, position = 'bottom-right', className }: {
  toasts: { id: string; title?: string; message: string; variant?: 'default' | 'success' | 'error' | 'warning'; duration?: number }[]
  onDismiss: (id: string) => void
  position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'
  className?: string
}) {
  const positionClasses =
    position === 'top-right' ? 'top-4 right-4' :
    position === 'top-left' ? 'top-4 left-4' :
    position === 'bottom-left' ? 'bottom-4 left-4' :
    'bottom-4 right-4'
  const look = {
    default: { Icon: Info, icon: 'text-foreground bg-muted' },
    success: { Icon: CheckCircle2, icon: 'text-primary bg-primary/10' },
    error: { Icon: XCircle, icon: 'text-destructive bg-destructive/10' },
    warning: { Icon: AlertTriangle, icon: 'text-accent-foreground bg-accent/40' },
  }
  return (
    <RToast.Provider swipeDirection={position.indexOf('right') !== -1 ? 'right' : 'left'}>
      {toasts.map(t => {
        const { Icon, icon } = look[t.variant ?? 'default']
        return (
          <RToast.Root
            key={t.id}
            duration={t.duration ?? 4000}
            onOpenChange={open => { if (!open) onDismiss(t.id) }}
            className="pointer-events-auto flex w-full items-start gap-3 rounded-lg border border-border bg-card/95 p-3.5 text-card-foreground shadow-2xl backdrop-blur-md animate-scale-in"
          >
            <div className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', icon)}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              {t.title && <RToast.Title className="text-sm font-semibold text-foreground">{t.title}</RToast.Title>}
              <RToast.Description className="text-sm text-muted-foreground">{t.message}</RToast.Description>
            </div>
            <RToast.Close aria-label="Dismiss" className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"><X className="h-3.5 w-3.5" /></RToast.Close>
          </RToast.Root>
        )
      })}
      <RToast.Viewport className={cn('fixed z-50 flex w-full max-w-sm list-none flex-col gap-2 p-4', positionClasses, className)} />
    </RToast.Provider>
  )
}
`,
  ListReorder: String.raw`function ListReorderRow({ id, index, count, move }: { id: string; index: number; count: number; move: (i: number, d: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  const style = { transform: transform ? 'translate3d(0,' + transform.y + 'px,0)' : undefined, transition }
  return (
    <li ref={setNodeRef} style={style} className={cn('flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3', isDragging && 'relative z-10 shadow-lg')}>
      <button type="button" {...attributes} {...listeners} aria-label={'Drag ' + id} className="cursor-grab touch-none rounded-md text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><GripVertical className="h-4 w-4" aria-hidden="true" /></button>
      <span className="w-5 text-sm tabular-nums text-muted-foreground">{index + 1}</span><span className="flex-1 text-sm text-foreground">{id}</span>
      <button type="button" aria-label={'Move ' + id + ' up'} disabled={index === 0} onClick={() => move(index, -1)} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><IcChevronUp className="h-4 w-4" aria-hidden="true" /></button>
      <button type="button" aria-label={'Move ' + id + ' down'} disabled={index === count - 1} onClick={() => move(index, 1)} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><IcChevronDown className="h-4 w-4" aria-hidden="true" /></button>
    </li>
  )
}
export function ListReorder({ items = [], onChange }: { items?: string[]; onChange?: (next: string[]) => void }) {
  const [list, setList] = useState(items)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const commit = (next: string[]) => { setList(next); onChange?.(next) }
  const move = (i: number, d: number) => { const j = i + d; if (j >= 0 && j < list.length) commit(arrayMove(list, i, j)) }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => { if (over && active.id !== over.id) commit(arrayMove(list, list.indexOf(String(active.id)), list.indexOf(String(over.id)))) }}
    >
      <SortableContext items={list} strategy={verticalListSortingStrategy}>
        <ol className="max-w-md space-y-2" aria-label="Order of items">
          {list.map((it, i) => <ListReorderRow key={it} id={it} index={i} count={list.length} move={move} />)}
        </ol>
      </SortableContext>
    </DndContext>
  )
}
`,
}

export const REPLACED_KIT_COMPONENTS = Object.keys(REPLACEMENTS)

/** One top-level kit function, from its `export function` line to the closing brace at the start of a line. */
const block = (name: string) => new RegExp(`^export function ${name}[(<][\\s\\S]*?^\\}\\n`, 'm')

function build(): { source: string; missing: string[] } {
  let source = WYBER_UI_KIT_SOURCE
  const missing: string[] = []
  for (const [name, code] of Object.entries(REPLACEMENTS)) {
    if (!block(name).test(source)) { missing.push(name); continue }
    source = source.replace(block(name), () => code)
  }
  return { source: IMPORTS + source, missing }
}

export const STACK2_KIT = build()
