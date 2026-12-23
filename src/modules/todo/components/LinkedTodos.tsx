import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, ChevronDown, ChevronRight, ListChecks, Loader2, Users, UserCircle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useTodoAccess, useLinkedTodos, fmtDateTimeDE, fmtHours, personName } from '../hooks'

/** Kasten „ToDo“ in Nutzung / Gastro-Event: alle verknüpften Aufgaben (auch erledigte), nach Erstellungsdatum. */
export default function LinkedTodos({ usageId, groupId }: { usageId?: string; groupId?: string }) {
  const access = useTodoAccess()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const hasTarget = !!(usageId || groupId)
  const { data: tasks = [], isLoading, error } = useLinkedTodos({ usageId, groupId }, access.canRead)

  // Rollen ohne ToDo-Zugriff (z. B. Saunameister) sehen den Kasten nicht
  if (!access.canRead) return null

  const openCount = tasks.filter(t => !t.is_done).length

  return (
    <Card>
      <CardHeader className="p-0">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          className="flex w-full items-center gap-2 px-6 py-4 text-left"
          aria-expanded={open}
        >
          {open ? <ChevronDown className="h-4 w-4 text-gray-500" /> : <ChevronRight className="h-4 w-4 text-gray-500" />}
          <ListChecks className="h-4 w-4 text-indigo-500" />
          <CardTitle className="text-lg">ToDo</CardTitle>
          {hasTarget && tasks.length > 0 && (
            <span className="ml-1 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700" title="davon offen">
              {tasks.length}{openCount !== tasks.length ? ` (${openCount} offen)` : ''}
            </span>
          )}
        </button>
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
          {hasTarget && !isLoading && !error && tasks.length === 0 && (
            <p className="text-sm text-gray-400">Keine verknüpften ToDo.</p>
          )}

          {tasks.map(t => {
            const total = t.entries.reduce((s, e) => s + (e.hour_to - e.hour_from), 0)
            const over = t.hours_budget != null && total > t.hours_budget
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(`/todo?task=${t.id}`)}
                className={`w-full rounded-lg border p-3 text-left hover:shadow-sm transition-shadow ${t.is_done ? 'bg-gray-50' : 'bg-white'}`}
                title="In der ToDo-Liste öffnen"
              >
                <div className="flex items-start gap-2">
                  {t.is_done
                    ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                    : <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />}
                  <p className="flex-1 whitespace-pre-line text-sm text-gray-900">{t.description}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${t.is_done ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                    {t.is_done ? 'Erledigt' : 'Offen'}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-6 text-xs text-gray-500">
                  <span>erstellt am {fmtDateTimeDE(t.created_at)}</span>
                  <span className="inline-flex items-center gap-1"><UserCircle className="h-3 w-3" /> {t.created_by_name ?? '–'}</span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {t.assignees.length ? t.assignees.map(a => personName(a.contact) || 'Unbekannt').join(', ') : 'kein Bearbeiter'}
                  </span>
                  <span className={over ? 'font-semibold text-red-600' : ''}>
                    Gebucht: {fmtHours(total)}{t.hours_budget != null ? ` von ${fmtHours(t.hours_budget)}` : ''}
                  </span>
                </div>
              </button>
            )
          })}
        </CardContent>
      )}
    </Card>
  )
}
