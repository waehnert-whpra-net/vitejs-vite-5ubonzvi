import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, CalendarDays, ChevronDown, PartyPopper, Search, X } from 'lucide-react'
import { usePropertyUnits, usePropertyUsages, useGroupUsages } from '@/modules/properties/hooks/useProperties'
import {
  unitLabel, usageLabel, groupLabel, taskLink,
  type TodoLink, type TodoLinkKind, type TodoTask,
} from '../hooks'

export const linkStyle: Record<TodoLinkKind, { cls: string; icon: typeof Building2 }> = {
  unit:  { cls: 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100',     icon: Building2 },
  usage: { cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100', icon: CalendarDays },
  group: { cls: 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100',     icon: PartyPopper },
}

/** Klickbares Badge, das zur verknüpften Einheit / Nutzung / zum Gastro-Event springt. */
export function LinkBadge({ task, className = '' }: { task: Parameters<typeof taskLink>[0]; className?: string }) {
  const navigate = useNavigate()
  const link = taskLink(task)
  if (!link) return null
  const { cls, icon: Icon } = linkStyle[link.kind]
  return (
    <button
      type="button"
      onClick={e => { e.stopPropagation(); navigate(link.url) }}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${cls} ${className}`}
      title={`${link.typeLabel} öffnen`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span className="font-medium">{link.typeLabel}:</span>
      <span className="max-w-[16rem] truncate">{link.label}</span>
    </button>
  )
}

const KINDS: { kind: TodoLinkKind; label: string }[] = [
  { kind: 'unit',  label: 'Einheit' },
  { kind: 'usage', label: 'Nutzung' },
  { kind: 'group', label: 'Gastro-Event' },
]

type Item = { id: string; label: string }

type Render = (items: Item[], loading: boolean) => React.ReactNode

// Jede Art lädt nur ihre eigene Liste – und erst, wenn die Auswahl geöffnet wird.
function UnitItems({ children }: { children: Render }) {
  const { data, isLoading } = usePropertyUnits()
  return <>{children((data ?? []).map(u => ({ id: u.id, label: unitLabel(u) })), isLoading)}</>
}
function UsageItems({ children }: { children: Render }) {
  const { data, isLoading } = usePropertyUsages()
  return <>{children((data ?? []).map(u => ({ id: u.id, label: usageLabel(u as any) })), isLoading)}</>
}
function GroupItems({ children }: { children: Render }) {
  const { data, isLoading } = useGroupUsages()
  return <>{children((data ?? []).map(g => ({ id: g.id, label: groupLabel(g as any) })), isLoading)}</>
}
function ItemsLoader({ kind, children }: { kind: TodoLinkKind; children: Render }) {
  if (kind === 'unit') return <UnitItems>{children}</UnitItems>
  if (kind === 'usage') return <UsageItems>{children}</UsageItems>
  return <GroupItems>{children}</GroupItems>
}

type Props = {
  value: TodoLink | null
  onChange: (v: TodoLink | null) => void
  /** Aufgabe mit ihren geladenen Verknüpfungsdaten (für den Anzeigetext des aktuellen Standes) */
  task: TodoTask | null
  disabled?: boolean
}

/** Verknüpfung einer Aufgabe mit genau einer Einheit, Nutzung oder einem Gastro-Event. */
export default function LinkPicker({ value, onChange, task, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<TodoLinkKind>(value?.kind ?? 'unit')
  const [q, setQ] = useState('')
  const filterItems = (items: Item[]) => {
    const needle = q.trim().toLowerCase()
    return (needle ? items.filter(i => i.label.toLowerCase().includes(needle)) : items).slice(0, 100)
  }

  // Anzeige des aktuell gewählten Standes (auch wenn noch nicht gespeichert)
  const savedLink = task ? taskLink(task) : null
  const current = value && savedLink && savedLink.kind === value.kind && savedLink.id === value.id ? savedLink : null
  const style = value ? linkStyle[value.kind] : null
  const Icon = style?.icon

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-1.5">
        {!value && <span className="text-xs text-gray-400">keine Verknüpfung</span>}
        {value && task && current && <LinkBadge task={task} />}
        {value && !current && style && Icon && (
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${style.cls.replace(/hover:\S+/g, '')}`}>
            <Icon className="h-3 w-3" />
            {KINDS.find(k => k.kind === value.kind)?.label} (wird beim Speichern verknüpft)
          </span>
        )}
        {!disabled && (
          <>
            {value && (
              <button type="button" onClick={() => onChange(null)} className="inline-flex items-center gap-0.5 rounded-full border border-gray-300 px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-50" title="Verknüpfung entfernen">
                <X className="h-3 w-3" /> Entfernen
              </button>
            )}
            <button type="button" onClick={() => setOpen(o => !o)} className="inline-flex items-center gap-1 rounded-full border border-gray-300 px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-50">
              {value ? 'Ändern' : 'Verknüpfen'} <ChevronDown className="h-3 w-3" />
            </button>
          </>
        )}
      </div>

      {open && !disabled && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute z-50 mt-1 w-[min(22rem,90vw)] rounded-md border bg-white shadow-lg">
            <div className="flex border-b text-xs">
              {KINDS.map(k => (
                <button
                  key={k.kind}
                  type="button"
                  onClick={() => { setKind(k.kind); setQ('') }}
                  className={`flex-1 px-2 py-2 ${kind === k.kind ? 'border-b-2 border-blue-600 font-semibold text-blue-700' : 'text-gray-600 hover:bg-gray-50'}`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 border-b px-2 py-1.5">
              <Search className="h-3.5 w-3.5 text-gray-400" />
              <input
                autoFocus
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Suchen…"
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
            <div className="max-h-64 overflow-y-auto py-1">
              <ItemsLoader kind={kind}>
                {(items, loading) => {
                  const filtered = filterItems(items)
                  return (
                    <>
                      {loading && <p className="px-3 py-2 text-sm text-gray-400">Wird geladen…</p>}
                      {!loading && filtered.length === 0 && <p className="px-3 py-2 text-sm text-gray-400">Nichts gefunden</p>}
                      {filtered.map(i => (
                        <button
                          key={i.id}
                          type="button"
                          onClick={() => { onChange({ kind, id: i.id }); setOpen(false); setQ('') }}
                          className={`w-full px-3 py-2 text-left text-sm hover:bg-gray-50 ${value?.kind === kind && value.id === i.id ? 'bg-blue-50 font-medium' : ''}`}
                        >
                          {i.label}
                        </button>
                      ))}
                    </>
                  )
                }}
              </ItemsLoader>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
