import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Clock, Eye, ListChecks, Paperclip, Pencil, Trash2, UserCircle, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  openTodoAttachment, entryHours, fmtDateDE, fmtDateTimeDE, fmtHour, fmtHours, personName,
  type TodoTask, type TodoTimeEntry,
} from '../hooks'

type Props = {
  task: TodoTask
  entries: TodoTimeEntry[]
  canEdit: boolean
  highlight?: boolean
  onEdit: () => void
  onDelete?: () => void
}

/** Übersichtsbalken einer Aufgabe (nur Anzeige). Bearbeiten erst über das Stift-Symbol. */
export default function TaskRow({ task, entries, canEdit, highlight, onEdit, onDelete }: Props) {
  const [showTimes, setShowTimes] = useState(!!highlight)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (highlight) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlight])

  const total = entries.reduce((s, e) => s + entryHours(e), 0)
  const budget = task.hours_budget
  const over = budget != null && total > budget
  const sorted = [...entries].sort((a, b) =>
    a.work_date === b.work_date ? a.hour_from - b.hour_from : a.work_date.localeCompare(b.work_date))

  return (
    <Card
      id={`task-${task.id}`}
      ref={rootRef}
      className={`hover:shadow-md transition-shadow ${highlight ? 'ring-2 ring-blue-300 border-blue-400' : ''} ${task.is_done ? 'bg-gray-50' : ''}`}
    >
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-start gap-3">
          <div className={`hidden sm:flex w-11 h-11 rounded-lg items-center justify-center shrink-0 ${task.is_done ? 'bg-green-100' : 'bg-indigo-100'}`}>
            {task.is_done
              ? <CheckCircle2 className="h-6 w-6 text-green-600" />
              : <ListChecks className="h-6 w-6 text-indigo-600" />}
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            {/* Aufgabentext + Status */}
            <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
              <p className={`font-semibold whitespace-pre-line break-words ${task.is_done ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                {task.description}
              </p>
              <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${task.is_done ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                {task.is_done ? 'Erledigt' : 'Offen'}
              </span>
            </div>

            {/* Badges: Ersteller, Bearbeiter, Anhänge, Budget */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 text-gray-700 px-2 py-0.5" title={`erstellt am ${fmtDateTimeDE(task.created_at)}`}>
                <UserCircle className="h-3 w-3" /> Ersteller: {task.created_by_name ?? '–'}
              </span>
              {task.assignees.length === 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-50 text-gray-400 px-2 py-0.5 border border-dashed">
                  <Users className="h-3 w-3" /> kein Bearbeiter
                </span>
              )}
              {task.assignees.map(a => (
                <span key={a.contact_id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-800 px-2 py-0.5 border border-indigo-100">
                  <Users className="h-3 w-3" /> Bearbeiter: {personName(a.contact) || 'Unbekannt'}
                </span>
              ))}
              {task.attachments.map(att => (
                <button
                  key={att.id}
                  type="button"
                  onClick={() => openTodoAttachment(att).catch(err => alert(err?.message))}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-50 text-sky-800 px-2 py-0.5 border border-sky-100 hover:bg-sky-100"
                  title="Anhang öffnen"
                >
                  <Paperclip className="h-3 w-3" /><span className="max-w-[10rem] truncate">{att.file_name}</span>
                </button>
              ))}
            </div>

            {/* Zeile: erstellt am, Budget, Zeiten */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
              <span>erstellt am {fmtDateTimeDE(task.created_at)}</span>
              <span className={over ? 'font-semibold text-red-600' : ''}>
                Gebucht: {fmtHours(total)}{budget != null ? ` von ${fmtHours(budget)}` : ' (ohne Budget)'}
              </span>
              <button
                type="button"
                onClick={() => setShowTimes(s => !s)}
                className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2 py-0.5 text-gray-700 hover:bg-gray-50"
              >
                {showTimes ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <Clock className="h-3.5 w-3.5" /> Zeiten ({entries.length})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {canEdit ? (
              <>
                <Button variant="ghost" size="icon" onClick={onEdit} title="Aufgabe bearbeiten">
                  <Pencil className="h-4 w-4" />
                </Button>
                {onDelete && (
                  <Button variant="ghost" size="icon" onClick={onDelete} title="Löschen" className="text-destructive hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </>
            ) : (
              <Button variant="ghost" size="icon" onClick={onEdit} title="Aufgabe ansehen (nur lesen)">
                <Eye className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {showTimes && (
          <div className="mt-3 rounded-md bg-gray-50 border border-gray-200 divide-y">
            {sorted.length === 0 && <p className="px-3 py-2 text-sm text-gray-400">Noch keine Zeiten gebucht</p>}
            {sorted.map(e => (
              <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm">
                <span className="font-medium text-gray-800">{fmtDateDE(e.work_date)}</span>
                <span className="text-gray-600">{fmtHour(e.hour_from)}–{fmtHour(e.hour_to)}</span>
                <span className="text-gray-500">({fmtHours(entryHours(e))})</span>
                <span className="text-indigo-800">{personName(e.worker) || '–'}</span>
                {e.notes && <span className="basis-full text-xs text-gray-500 whitespace-pre-line">{e.notes}</span>}
              </div>
            ))}
            {sorted.length > 0 && (
              <div className="px-3 py-2 text-sm font-medium text-gray-800 flex justify-between">
                <span>Gesamt</span><span>{fmtHours(total)}</span>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
