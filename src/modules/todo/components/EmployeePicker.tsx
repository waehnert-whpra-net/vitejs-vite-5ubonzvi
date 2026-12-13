import { useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'
import { useEmployeeContacts } from '@/hooks/useContacts'

type Person = { id: string; name: string }

type Props = {
  value: string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
  /** Namen bereits zugewiesener Personen, falls sie nicht (mehr) in der Mitarbeiterliste stehen */
  knownNames?: Record<string, string>
}

/** Mehrfachauswahl von Mitarbeiter-Kontakten (Chips + aufklappbare Checkliste). */
export default function EmployeePicker({ value, onChange, disabled, knownNames = {} }: Props) {
  const { data: employees = [] } = useEmployeeContacts()
  const [open, setOpen] = useState(false)

  const people: Person[] = employees.map(e => ({
    id: e.id,
    name: [e.first_name, e.last_name].filter(Boolean).join(' ') || '–',
  }))
  const nameOf = (id: string) => people.find(p => p.id === id)?.name ?? knownNames[id] ?? 'Unbekannt'

  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id])

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-1.5">
        {value.length === 0 && <span className="text-xs text-gray-400">niemand zugewiesen</span>}
        {value.map(id => (
          <span key={id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-100 pl-2 pr-1 py-0.5 text-xs text-indigo-900">
            {nameOf(id)}
            {!disabled && (
              <button type="button" onClick={() => toggle(id)} className="p-0.5 rounded-full hover:bg-indigo-100" title="Entfernen">
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            className="inline-flex items-center gap-1 rounded-full border border-gray-300 px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-50"
          >
            Auswählen <ChevronDown className="h-3 w-3" />
          </button>
        )}
      </div>
      {open && !disabled && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute z-50 mt-1 w-64 max-h-64 overflow-y-auto rounded-md border bg-white shadow-lg py-1">
            {people.length === 0 && <p className="px-3 py-2 text-sm text-gray-400">Keine Mitarbeiter vorhanden</p>}
            {people.map(p => {
              const on = value.includes(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p.id)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-gray-50"
                >
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${on ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300'}`}>
                    {on && <Check className="h-3 w-3" />}
                  </span>
                  {p.name}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
