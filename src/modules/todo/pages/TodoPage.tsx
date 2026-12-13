import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Paperclip, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePersistedState } from '@/hooks/usePersistedState'
import CollapsibleCard from '../components/CollapsibleCard'
import TodoTabs from '../components/TodoTabs'
import TaskCard from '../components/TaskCard'
import TimeEntryForm from '../components/TimeEntryForm'
import {
  useTodoAccess, useTodoTasks, useTodoTimeEntries, useDeleteTodoEntry, openTodoAttachment,
  entryHours, firstLine, fmtDateDE, fmtHour, fmtHours, personName,
  type TodoTimeEntry,
} from '../hooks'

type StatusFilter = 'open' | 'done' | 'all'

export default function TodoPage() {
  const access = useTodoAccess()
  const { data: tasks = [], isLoading: tasksLoading } = useTodoTasks()
  const { data: entries = [], isLoading: entriesLoading } = useTodoTimeEntries()
  const delEntry = useDeleteTodoEntry()
  const [params, setParams] = useSearchParams()

  const [tasksOpen, setTasksOpen] = usePersistedState('todo.tasksOpen', true)
  const [timesOpen, setTimesOpen] = usePersistedState('todo.timesOpen', true)
  const [status, setStatus] = usePersistedState<StatusFilter>('todo.status', 'open')
  const [onlyMine, setOnlyMine] = usePersistedState('todo.onlyMine', false)
  const [onlyMyTimes, setOnlyMyTimes] = usePersistedState('todo.onlyMyTimes', false)

  const [creating, setCreating] = useState(false)
  const [editingEntry, setEditingEntry] = useState<TodoTimeEntry | null>(null)
  const [presetTaskId, setPresetTaskId] = useState<string | undefined>()

  const focusTaskId = params.get('task')

  // Sprung aus dem Kalender: Aufgaben aufklappen, Filter ggf. weiten
  useEffect(() => {
    if (!focusTaskId || tasks.length === 0) return
    setTasksOpen(true)
    const t = tasks.find(x => x.id === focusTaskId)
    if (t) {
      if (t.is_done && status === 'open') setStatus('all')
      if (onlyMine) setOnlyMine(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTaskId, tasks.length])

  const entriesByTask = useMemo(() => {
    const m = new Map<string, TodoTimeEntry[]>()
    for (const e of entries) {
      const arr = m.get(e.task_id) ?? []
      arr.push(e)
      m.set(e.task_id, arr)
    }
    return m
  }, [entries])

  const taskById = useMemo(() => new Map(tasks.map(t => [t.id, t])), [tasks])

  const visibleTasks = tasks.filter(t => {
    if (status === 'open' && t.is_done) return false
    if (status === 'done' && !t.is_done) return false
    if (onlyMine && access.myContactId && !t.assignees.some(a => a.contact_id === access.myContactId)) return false
    return true
  })

  const visibleEntries = entries.filter(e => !onlyMyTimes || !access.myContactId || e.worker_contact_id === access.myContactId)

  const startEditEntry = (e: TodoTimeEntry) => {
    setTimesOpen(true)
    setEditingEntry(e)
    setPresetTaskId(undefined)
    setTimeout(() => document.getElementById('time-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  const gotoTask = (taskId: string) => {
    const next = new URLSearchParams(params)
    next.set('task', taskId)
    setParams(next, { replace: true })
  }

  if (access.role === undefined) return <div className="p-6 text-gray-500">Wird geladen…</div>
  if (!access.canRead) return <div className="p-6 text-gray-500">Für Ihre Rolle ist der Bereich ToDo nicht freigegeben.</div>

  const selectCls = 'rounded-md border border-input bg-background px-2 py-1.5 text-sm'

  return (
    <div className="p-3 sm:p-6 max-w-4xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">ToDo</h1>
        <TodoTabs />
      </div>

      {/* ── Aufgaben ─────────────────────────────────────────────────────────── */}
      <CollapsibleCard
        title="Aufgaben"
        count={visibleTasks.length}
        open={tasksOpen}
        onToggle={() => setTasksOpen(!tasksOpen)}
        actions={access.canWrite && (
          <Button size="sm" className="gap-1.5" onClick={() => { setTasksOpen(true); setCreating(true) }}>
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Neue Aufgabe</span><span className="sm:hidden">Neu</span>
          </Button>
        )}
      >
        <div className="flex flex-wrap items-center gap-3">
          <select className={selectCls} value={status} onChange={e => setStatus(e.target.value as StatusFilter)}>
            <option value="open">Offen</option>
            <option value="done">Erledigt</option>
            <option value="all">Alle</option>
          </select>
          {access.myContactId && (
            <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
              <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} />
              Nur meine
            </label>
          )}
        </div>

        {creating && access.canWrite && (
          <TaskCard
            task={null} entries={[]} canEdit
            canEditEntry={() => false} onEditEntry={() => {}}
            onClose={() => setCreating(false)}
          />
        )}

        {tasksLoading && <p className="text-sm text-gray-400">Wird geladen…</p>}
        {!tasksLoading && visibleTasks.length === 0 && !creating && (
          <p className="text-sm text-gray-400">Keine Aufgaben{status === 'open' ? ' offen' : ''}.</p>
        )}
        {visibleTasks.map(t => (
          <TaskCard
            key={t.id}
            task={t}
            entries={entriesByTask.get(t.id) ?? []}
            canEdit={access.canEditTask(t)}
            canEditEntry={access.canEditEntry}
            onEditEntry={startEditEntry}
            highlight={focusTaskId === t.id}
            openTimesInitially={focusTaskId === t.id}
          />
        ))}
      </CollapsibleCard>

      {/* ── Zeiterfassung ────────────────────────────────────────────────────── */}
      <CollapsibleCard
        title="Zeiterfassung"
        count={visibleEntries.length}
        open={timesOpen}
        onToggle={() => setTimesOpen(!timesOpen)}
      >
        {access.canWrite && (
          <div id="time-form">
            <TimeEntryForm
              key={editingEntry?.id ?? 'new'}
              tasks={tasks}
              entry={editingEntry}
              presetTaskId={presetTaskId}
              isAdmin={access.isAdmin}
              myContactId={access.myContactId}
              onDone={() => setEditingEntry(null)}
            />
          </div>
        )}

        {access.myContactId && (
          <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4" checked={onlyMyTimes} onChange={e => setOnlyMyTimes(e.target.checked)} />
            Nur meine Zeiten
          </label>
        )}

        {entriesLoading && <p className="text-sm text-gray-400">Wird geladen…</p>}
        {!entriesLoading && visibleEntries.length === 0 && <p className="text-sm text-gray-400">Noch keine Zeiten erfasst.</p>}

        <div className="divide-y rounded-md border">
          {visibleEntries.map(e => {
            const task = taskById.get(e.task_id)
            const editable = access.canEditEntry(e)
            return (
              <div key={e.id} className={`flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2 text-sm ${editingEntry?.id === e.id ? 'bg-blue-50' : ''}`}>
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium text-gray-900">{fmtDateDE(e.work_date)}</span>
                    <span className="text-gray-700">{fmtHour(e.hour_from)}–{fmtHour(e.hour_to)}</span>
                    <span className="text-gray-500">({fmtHours(entryHours(e))})</span>
                  </div>
                  <div className="text-indigo-800">{personName(e.worker) || '–'}</div>
                  {task && (
                    <button type="button" onClick={() => gotoTask(task.id)} className="text-left text-blue-700 hover:underline">
                      {firstLine(task.description, 80)}
                    </button>
                  )}
                  {e.notes && <p className="text-xs text-gray-500 whitespace-pre-line">{e.notes}</p>}
                  {e.attachments.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {e.attachments.map(a => (
                        <button key={a.id} type="button" onClick={() => openTodoAttachment(a).catch(err => alert(err?.message))}
                          className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs hover:text-blue-700">
                          <Paperclip className="h-3 w-3" /><span className="max-w-[9rem] truncate">{a.file_name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {editable && (
                  <div className="flex gap-1">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Bearbeiten" onClick={() => startEditEntry(e)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Löschen"
                      onClick={() => { if (confirm('Diesen Zeiteintrag löschen?')) delEntry.mutate(e) }}>
                      <Trash2 className="h-4 w-4 text-red-400" />
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </CollapsibleCard>
    </div>
  )
}
