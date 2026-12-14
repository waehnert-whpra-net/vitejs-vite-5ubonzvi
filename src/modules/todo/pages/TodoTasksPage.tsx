import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePersistedState } from '@/hooks/usePersistedState'
import TodoTabs from '../components/TodoTabs'
import TaskCard from '../components/TaskCard'
import TaskRow from '../components/TaskRow'
import {
  useTodoAccess, useTodoTasks, useTodoTimeEntries, useDeleteTodoTask,
  type TodoTimeEntry,
} from '../hooks'

type StatusFilter = 'open' | 'done' | 'all'

/** ToDo-Liste: Übersichtsbalken; Bearbeitung erst nach Klick auf das Stift-Symbol. */
export default function TodoTasksPage() {
  const access = useTodoAccess()
  const { data: tasks = [], isLoading } = useTodoTasks()
  const { data: entries = [] } = useTodoTimeEntries()
  const del = useDeleteTodoTask()
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const [status, setStatus] = usePersistedState<StatusFilter>('todo.status', 'open')
  const [onlyMine, setOnlyMine] = usePersistedState('todo.onlyMine', false)
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const focusTaskId = params.get('task')

  // Sprung aus dem Kalender / der Zeiterfassung: Filter so weiten, dass die Aufgabe sichtbar ist
  useEffect(() => {
    if (!focusTaskId || tasks.length === 0) return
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

  const visible = tasks.filter(t => {
    if (status === 'open' && t.is_done) return false
    if (status === 'done' && !t.is_done) return false
    if (onlyMine && access.myContactId && !t.assignees.some(a => a.contact_id === access.myContactId)) return false
    return true
  })

  if (access.role === undefined) return <div className="p-6 text-gray-500">Wird geladen…</div>
  if (!access.canRead) return <div className="p-6 text-gray-500">Für Ihre Rolle ist der Bereich ToDo nicht freigegeben.</div>

  const selectCls = 'rounded-md border border-input bg-background px-2 py-1.5 text-sm'

  return (
    <div className="p-3 sm:p-6 max-w-4xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">ToDo</h1>
        <TodoTabs />
      </div>

      {/* Filter + Neu */}
      <div className="flex flex-wrap items-center gap-3">
        <select className={selectCls} value={status} onChange={e => setStatus(e.target.value as StatusFilter)}>
          <option value="open">Offen</option>
          <option value="done">Erledigt</option>
          <option value="all">Alle</option>
        </select>
        {access.myContactId && (
          <label className="inline-flex items-center gap-1.5 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} />
            Nur meine Aufgaben
          </label>
        )}
        <span className="text-sm text-gray-400">{visible.length} {visible.length === 1 ? 'Aufgabe' : 'Aufgaben'}</span>
        {access.canWrite && (
          <Button size="sm" className="ml-auto gap-1.5" onClick={() => { setEditingId(null); setCreating(true) }}>
            <Plus className="h-4 w-4" /> Neue Aufgabe
          </Button>
        )}
      </div>

      {creating && access.canWrite && (
        <TaskCard
          task={null} entries={[]} canEdit
          canEditEntry={() => false} onEditEntry={() => {}}
          onClose={() => setCreating(false)}
        />
      )}

      {isLoading && <p className="text-sm text-gray-400">Wird geladen…</p>}
      {!isLoading && visible.length === 0 && !creating && (
        <p className="text-sm text-gray-400">Keine Aufgaben{status === 'open' ? ' offen' : ''}.</p>
      )}

      <div className="space-y-2">
        {visible.map(t => {
          const canEdit = access.canEditTask(t)
          if (editingId === t.id) {
            return (
              <TaskCard
                key={t.id}
                task={t}
                entries={entriesByTask.get(t.id) ?? []}
                canEdit={canEdit}
                canEditEntry={() => false}
                onEditEntry={() => {}}
                onClose={() => setEditingId(null)}
                highlight
              />
            )
          }
          return (
            <TaskRow
              key={t.id}
              task={t}
              entries={entriesByTask.get(t.id) ?? []}
              canEdit={canEdit}
              highlight={focusTaskId === t.id}
              canRecord={access.canWrite}
              onRecord={() => navigate(`/todo/times?new=${t.id}`)}
              onEdit={() => { setCreating(false); setEditingId(t.id) }}
              onDelete={canEdit ? () => { if (confirm('Aufgabe wirklich löschen?')) del.mutate(t.id) } : undefined}
            />
          )
        })}
      </div>
    </div>
  )
}
