import { useNavigate, useLocation } from 'react-router-dom'
import { CalendarDays, ListChecks } from 'lucide-react'

/** Umschalter zwischen Liste und Kalender der ToDo-Seite. */
export default function TodoTabs() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const inCal = pathname.startsWith('/todo/calendar')
  const base = 'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors'
  return (
    <div className="inline-flex rounded-lg bg-gray-100 p-0.5">
      <button type="button" onClick={() => navigate('/todo')}
        className={`${base} ${!inCal ? 'bg-white shadow-sm text-blue-700' : 'text-gray-600'}`}>
        <ListChecks className="h-4 w-4" /> Liste
      </button>
      <button type="button" onClick={() => navigate('/todo/calendar')}
        className={`${base} ${inCal ? 'bg-white shadow-sm text-blue-700' : 'text-gray-600'}`}>
        <CalendarDays className="h-4 w-4" /> Kalender
      </button>
    </div>
  )
}
