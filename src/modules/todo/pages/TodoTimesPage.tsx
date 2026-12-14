import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Clock, Eye, Paperclip, Pencil, Plus, Trash2, UserCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { usePersistedState } from '@/hooks/usePersistedState'
import TodoTabs from '../components/TodoTabs'
import TimeEntryForm from '../components/TimeEntryForm'
import {
  useTodoAccess, useTodoTasks, useTodoTimeEntries, useDeleteTodoEntry, openTodoAttachment,
  entryHours, shortText, fmtDateDE, fmtHour, fmtHours, personName,
} from '../hooks'

/** Zeiterfassung: Übersichtsliste; Bearbeitung erst nach Klick auf das Stift-Symbol. */
export default function TodoTimesPage() {
  const navigate = useNavigate()
  const access = useTodoAccess()
  const { data: tasks = [] } = useTodoTasks()
  const { data: entries = [], isLoading } = useTodoTimeEntries()
  const delEntry = useDeleteTodoEntry()

  const [onlyMine, setOnlyMine] = usePersistedState('todo.onlyMyTimes', false)
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [presetTaskId, setPresetTaskId] = useState<string | undefined>()
  const [params, setParams] = useSearchParams()

  // Sprung aus der ToDo-Liste (Button "Erfassen"): neue Zeit für diese Aufgabe öffnen
  const newForTask = params.get('new')
  useEffect(() => {
    if (!newForTask) return
    setPresetTaskId(newForTask)
    setEditingId(null)
    setCreating(true)
    setParams({}, { replace: true })
  }, [newForTask, setParams])

  const taskById = new Map(tasks.map(t => [t.id, t]))
  const visible = entries.filter(e => !onlyMine || !access.myContactId || e.worker_contact_id === access.myContactId)
  const total = visible.reduce((s, e) => s + entryHours(e), 0)

  if (access.role === undefined) return <div className="p-6 text-gray-500">Wird geladen…</div>
  if (!access.canRead) return <div className="p-6 text-gray-500">Für Ihre Rolle ist der Bereich ToDo nicht freigegeben.</div>

  return (
    <div className="p-3 sm:p-6 max-w-4xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">ToDo</h1>
        <TodoTabs />
      </div>

      {/* Filter + Neu */}
      <div className="flex flex-wrap items-center gap-3">
        {access.myContactId && (
          <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} />
            Nur meine Zeiten
          </label>
        )}
        <span className="text-sm text-gray-400">{visible.length} {visible.length === 1 ? 'Eintrag' : 'Einträge'} · {fmtHours(total)}</span>
        {access.canWrite && (
          <Button size="sm" className="ml-auto gap-1.5" onClick={() => { setEditingId(null); setPresetTaskId(undefined); setCreating(true) }}>
            <Plus className="h-4 w-4" /> Zeit erfassen
          </Button>
        )}
      </div>

      {creating && access.canWrite && (
        <TimeEntryForm
          tasks={tasks} entry={null} presetTaskId={presetTaskId}
          isAdmin={access.isAdmin} myContactId={access.myContactId}
          onDone={() => setCreating(false)}
        />
      )}

      {isLoading && <p className="text-sm text-gray-400">Wird geladen…</p>}
      {!isLoading && visible.length === 0 && !creating && <p className="text-sm text-gray-400">Noch keine Zeiten erfasst.</p>}

      <div className="space-y-2">
        {visible.map(e => {
          const editable = access.canEditEntry(e)
          if (editingId === e.id) {
            return (
              <TimeEntryForm
                key={e.id}
                tasks={tasks} entry={e}
                isAdmin={access.isAdmin} myContactId={access.myContactId}
                onDone={() => setEditingId(null)}
              />
            )
          }
          const task = taskById.get(e.task_id)
          return (
            <Card key={e.id} className="hover:shadow-md transition-shadow">
              <CardContent className="p-3">
                <div className="flex items-center gap-3">
                  <div className="hidden sm:flex w-11 h-11 rounded-lg items-center justify-center shrink-0 bg-indigo-100">
                    <Clock className="h-6 w-6 text-indigo-600" />
                  </div>
                  <div className="flex-1 min-w-0" title={e.notes ?? undefined}>
                    {/* Eine Zeile: Datum, Uhrzeit, Dauer, Aufgabe (max. 20 Zeichen), Erfassender, Anhänge */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold text-gray-900">{fmtDateDE(e.work_date)}</span>
                      <span className="text-gray-700">{fmtHour(e.hour_from)}–{fmtHour(e.hour_to)}</span>
                      <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">{fmtHours(entryHours(e))}</span>
                      {task && (
                        <button type="button" onClick={() => navigate(`/todo?task=${task.id}`)}
                          className="text-sm text-blue-700 hover:underline" title={task.description}>
                          Aufgabe: {shortText(task.description, 20)}
                        </button>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-800 px-2 py-0.5 text-xs border border-indigo-100">
                        <UserCircle className="h-3 w-3" /> {personName(e.worker) || '–'}
                      </span>
                      {e.attachments.map(a => (
                        <button key={a.id} type="button" onClick={() => openTodoAttachment(a).catch(err => alert(err?.message))}
                          className="inline-flex items-center gap-1 rounded-full bg-sky-50 text-sky-800 px-2 py-0.5 text-xs border border-sky-100 hover:bg-sky-100" title="Anhang öffnen">
                          <Paperclip className="h-3 w-3" /><span className="max-w-[8rem] truncate">{a.file_name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {editable ? (
                      <>
                        <Button variant="ghost" size="icon" title="Zeit bearbeiten" onClick={() => { setCreating(false); setEditingId(e.id) }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Löschen" className="text-destructive hover:text-destructive"
                          onClick={() => { if (confirm('Diesen Zeiteintrag löschen?')) delEntry.mutate(e) }}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
