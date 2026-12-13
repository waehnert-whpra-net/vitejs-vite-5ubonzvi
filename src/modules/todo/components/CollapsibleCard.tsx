import { ChevronDown, ChevronRight } from 'lucide-react'

type Props = {
  title: string
  count?: number
  open: boolean
  onToggle: () => void
  actions?: React.ReactNode
  children: React.ReactNode
}

/** Karte, die sich bis auf die Überschrift einklappen lässt (touch-freundlich: ganze Kopfzeile ist klickbar). */
export default function CollapsibleCard({ title, count, open, onToggle, actions, children }: Props) {
  return (
    <section className="rounded-xl border bg-white shadow-sm">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 text-left min-h-[2.25rem]"
        >
          {open ? <ChevronDown className="h-5 w-5 text-gray-500 shrink-0" /> : <ChevronRight className="h-5 w-5 text-gray-500 shrink-0" />}
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          {count != null && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">{count}</span>
          )}
        </button>
        {actions}
      </div>
      {open && <div className="border-t px-3 py-3 space-y-3">{children}</div>}
    </section>
  )
}
