import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import { Card, CardContent } from '@/components/ui/card'
import TodoTabs from '../components/TodoTabs'
import {
  useTodoAccess, useTodoTimeEntries, useTodoTasks, firstLine, personName, type TodoTimeEntry,
} from '../hooks'

const PALETTE = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777', '#ca8a04', '#4b5563']

function colorFor(id: string) {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

const pad = (n: number) => String(n).padStart(2, '0')

function nextDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + 1))
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

function toRange(e: TodoTimeEntry) {
  const start = `${e.work_date}T${pad(e.hour_from)}:00:00`
  const end = e.hour_to === 24 ? `${nextDay(e.work_date)}T00:00:00` : `${e.work_date}T${pad(e.hour_to)}:00:00`
  return { start, end }
}

export default function TodoCalendar() {
  const navigate = useNavigate()
  const access = useTodoAccess()
  const { data: entries = [], isLoading } = useTodoTimeEntries()
  const { data: tasks = [] } = useTodoTasks()
  const calendarRef = useRef<FullCalendar>(null)
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768
  const [view, setView] = useState(isMobile ? 'timeGridDay' : 'timeGridWeek')
  const [onlyMine, setOnlyMine] = useState(false)

  const taskById = useMemo(() => new Map(tasks.map(t => [t.id, t])), [tasks])

  const events = entries
    .filter(e => !onlyMine || !access.myContactId || e.worker_contact_id === access.myContactId)
    .map(e => {
      const color = colorFor(e.worker_contact_id)
      const task = taskById.get(e.task_id)
      return {
        id: e.id,
        title: `${personName(e.worker) || '–'} · ${firstLine(task?.description ?? '', 40)}`,
        ...toRange(e),
        backgroundColor: color,
        borderColor: color,
        extendedProps: { taskId: e.task_id },
      }
    })

  const changeView = (v: string) => {
    setView(v)
    calendarRef.current?.getApi().changeView(v)
  }

  if (access.role === undefined) return <div className="p-6 text-gray-500">Wird geladen…</div>
  if (!access.canRead) return <div className="p-6 text-gray-500">Für Ihre Rolle ist der Bereich ToDo nicht freigegeben.</div>

  const viewBtn = (v: string, label: string) => (
    <button
      key={v}
      type="button"
      onClick={() => changeView(v)}
      className={`px-3 py-1.5 text-sm rounded-md ${view === v ? 'bg-white shadow-sm text-blue-700 font-medium' : 'text-gray-600'}`}
    >
      {label}
    </button>
  )

  return (
    <div className="p-3 sm:p-6 max-w-6xl mx-auto space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">ToDo</h1>
        <TodoTabs />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg bg-gray-100 p-0.5">
          {viewBtn('dayGridMonth', 'Monat')}
          {viewBtn('timeGridWeek', 'Woche')}
          {viewBtn('timeGridDay', 'Tag')}
        </div>
        {access.myContactId && (
          <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} />
            Nur meine Zeiten
          </label>
        )}
        <span className="text-xs text-gray-400">Klick auf einen Eintrag öffnet die Aufgabe</span>
      </div>

      <Card>
        <CardContent className="p-2 sm:p-4">
          {isLoading && <p className="text-sm text-gray-400 mb-2">Wird geladen…</p>}
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin]}
            initialView={view}
            locale="de"
            firstDay={1}
            headerToolbar={{ left: 'prev,next today', center: 'title', right: '' }}
            buttonText={{ today: 'Heute' }}
            events={events}
            allDaySlot={false}
            scrollTime="07:00:00"
            slotDuration="01:00:00"
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            height={view === 'dayGridMonth' ? 'auto' : 640}
            eventDisplay="block"
            dayMaxEvents={4}
            moreLinkText={n => `+${n} weitere`}
            weekNumbers
            weekText="KW"
            eventClick={info => {
              navigate(`/todo?task=${info.event.extendedProps.taskId}&entry=${info.event.id}`)
            }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
