import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, ListChecks, Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import TaskRow from './TaskRow'
import TaskCard from './TaskCard'
import {
  useTodoAccess, useTodoTasks, useTodoTimeEntries, useDeleteTodoTask,
  type TodoLink, type TodoTimeEntry,
} from '../hooks'

/**
 * Kasten „ToDo“ in Nutzung / Gastro-Event: alle verknüpften Aufgaben (auch erledigte),
 * nach Erstellungsdatum (neueste zuerst) – mit demselben Aussehen und denselben Funktionen
 * (Stift → bearbeiten, Zeiten, Erfassen, Löschen) wie in der ToDo-Liste.
 */
export default function LinkedTodos({ usageId, groupId, unitId }: { usageId?: string; groupId?: string; unitId?: string }) {
  const access = useTodoAccess()
  const navigate = useNavigate()
  const del = useDeleteTodoTask()
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const hasTarget = !!(usageId || groupId || unitId)

  const { data: allTasks = [], isLoading, error } = useTodoTasks()
  const { data: entries = [] } = useTodoTimeEntries()

  const tasks = useMemo(
    () => allTasks.filter(t => (usageId ? t.usage_id === usageId : groupId ? t.group_usage_id === groupId : unitId ? t.unit_id === unitId : false)),
    [allTasks, usageId, groupId, unitId],
  )
  const entriesByTask = useMemo(() => {
    const m = new Map<string, TodoTimeEntry[]>()
    for (const e of entries) {
      const arr = m.get(e.task_id) ?? []
      arr.push(e)
      m.set(e.task_id, arr)
    }
    return m
  }, [entries])

  const presetLink: TodoLink | null = usageId ? { kind: 'usage', id: usageId } : groupId ? { kind: 'group', id: groupId } : unitId ? { kind: 'unit', id: unitId } : null

  // Rollen ohne ToDo-Zugriff (z. B. Saunameister) sehen den Kasten nicht
  if (!access.canRead) return null

  const openCount = tasks.filter(t => !t.is_done).length

  return (
    <Card>
      <CardHeader className="p-0">
        <div className="flex items-center gap-2 pr-4">
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            className="flex flex-1 items-center gap-2 px-6 py-4 text-left"
            aria-expanded={open}
          >
            {open ? <ChevronDown className="h-4 w-4 text-gray-500" /> : <ChevronRight className="h-4 w-4 text-gray-500" />}
            <ListChecks className="h-4 w-4 text-indigo-500" />
            <CardTitle className="text-lg">ToDo</CardTitle>
            <span className="ml-1 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700" title="Anzahl verknüpfter ToDo">
              {tasks.length}{tasks.length > 0 && openCount !== tasks.length ? ` (${openCount} offen)` : ''}
            </span>
          </button>
          {hasTarget && access.canWrite && !creating && (
            <Button
              type="button" size="sm" variant="outline" className="gap-1.5 shrink-0"
              onClick={() => { setOpen(true); setEditingId(null); setCreating(true) }}
            >
              <Plus className="h-4 w-4" /> Neues ToDo erstellen
            </Button>
          )}
        </div>
      </CardHeader>

      {open && (
        <CardContent className="space-y-2 pt-0">
          {!hasTarget && (
            <p className="text-sm text-gray-500">Verknüpfte ToDo erscheinen hier, sobald der Datensatz gespeichert wurde.</p>
          )}
          {hasTarget && isLoading && (
            <p className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Lade ToDo…</p>
          )}
          {hasTarget && error && (
            <p className="text-sm text-red-600">ToDo konnten nicht geladen werden: {(error as Error).message}</p>
          )}
          {hasTarget && !isLoading && !error && tasks.length === 0 && !creating && (
            <p className="text-sm text-gray-400">Keine verknüpften ToDo.</p>
          )}

          {creating && access.canWrite && (
            <TaskCard
              task={null} entries={[]} canEdit
              canEditEntry={() => false} onEditEntry={() => {}}
              presetLink={presetLink}
              onClose={() => setCreating(false)}
            />
          )}

          {tasks.map(t => {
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
                canRecord={access.canWrite}
                onRecord={() => navigate(`/todo/times?new=${t.id}`)}
                onEdit={() => { setCreating(false); setEditingId(t.id) }}
                onDelete={canEdit ? () => { if (confirm('Aufgabe wirklich löschen?')) del.mutate(t.id) } : undefined}
              />
            )
          })}
        </CardContent>
      )}
    </Card>
  )
}
