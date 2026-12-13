import { useNavigate, useLocation } from 'react-router-dom'
import { CalendarDays, Clock, ListChecks } from 'lucide-react'

const TABS = [
  { path: '/todo',          label: 'ToDo-Liste',    icon: ListChecks },
  { path: '/todo/times',    label: 'Zeiterfassung', icon: Clock },
  { path: '/todo/calendar', label: 'Kalender',      icon: CalendarDays },
]

/** Umschalter ganz oben: ToDo-Liste | Zeiterfassung | Kalender. */
export default function TodoTabs() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = pathname.startsWith('/todo/calendar') ? '/todo/calendar'
    : pathname.startsWith('/todo/times') ? '/todo/times'
    : '/todo'
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-lg bg-gray-100 p-0.5">
      {TABS.map(t => (
        <button
          key={t.path}
          type="button"
          onClick={() => navigate(t.path)}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
            active === t.path ? 'bg-white shadow-sm text-blue-700' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <t.icon className="h-4 w-4" /> {t.label}
        </button>
      ))}
    </div>
  )
}
