import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Info, ChevronDown, ChevronRight, Clock, Eye, ListChecks, Paperclip, Pencil, Plus, Trash2, UserCircle, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { LinkBadge } from './LinkPicker'
import {
  openTodoAttachment, shortText, entryHours, fmtDateDE, fmtDateTimeDE, isPastDate, fmtHour, fmtHours, personName,
  type TodoTask, type TodoTimeEntry,
} from '../hooks'

type Props = {
  task: TodoTask
  entries: TodoTimeEntry[]
  canEdit: boolean
  highlight?: boolean
  onEdit: () => void
  onDelete?: () => void
  /** Neue Zeit für diese Aufgabe erfassen (nur wenn der Nutzer Zeiten erfassen darf) */
  canRecord?: boolean
  onRecord?: () => void
}

/** Übersichtsbalken einer Aufgabe (nur Anzeige). Bearbeiten erst über das Stift-Symbol. */
export default function TaskRow({ task, entries, canEdit, highlight, onEdit, onDelete, canRecord, onRecord }: Props) {
  const [showTimes, setShowTimes] = useState(!!highlight)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (highlight) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlight])

  const total = entries.reduce((s, e) => s + entryHours(e), 0)
  const budget = task.hours_budget
  const over = budget != null && total > budget
  // Reine Informationsaufgabe: kein Stundenbudget → keine Angaben zu gebuchten Zeiten
  const isInfoTask = !(budget != null && budget > 0)
  const sorted = [...entries].sort((a, b) =>
    a.work_date === b.work_date ? b.hour_from - a.hour_from : b.work_date.localeCompare(a.work_date))

  return (
    <Card
      id={`task-${task.id}`}
      ref={rootRef}
      className={`hover:shadow-md transition-shadow ${highlight ? 'ring-2 ring-blue-300 border-blue-400' : ''} ${task.is_done ? 'bg-gray-50' : ''}`}
    >
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-start gap-3">
          {(() => {
            const noTime = !task.is_done && isInfoTask
            return (
              <div className={`hidden sm:flex w-11 h-11 rounded-lg items-center justify-center shrink-0 ${task.is_done ? 'bg-green-100' : noTime ? 'bg-red-100' : 'bg-indigo-100'}`}
                title={noTime ? 'Kein Stundenbudget' : undefined}>
                {task.is_done
                  ? <CheckCircle2 className="h-6 w-6 text-green-600" />
                  : noTime
                    ? <Info className="h-6 w-6 text-red-500" />
                    : <ListChecks className="h-6 w-6 text-indigo-600" />}
              </div>
            )
          })()}

          <div className="flex-1 min-w-0 space-y-1.5">
            {/* Zeile 1: Aufgabe (max. 20 Zeichen), Status, Ersteller, Bearbeiter */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={`font-semibold ${task.is_done ? 'text-gray-700' : 'text-gray-900'}`}
                title={task.description}
              >
                {shortText(task.description, 20)}
              </span>
              <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${task.is_done ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                {task.is_done ? 'Erledigt' : 'Offen'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 text-gray-700 px-2 py-0.5 text-xs" title={`erstellt am ${fmtDateTimeDE(task.created_at)}`}>
                <UserCircle className="h-3 w-3" /> Ersteller: {task.created_by_name ?? '–'}
              </span>
              <LinkBadge task={task} />
              {task.assignees.length === 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-50 text-gray-400 px-2 py-0.5 text-xs border border-dashed">
                  <Users className="h-3 w-3" /> kein Bearbeiter
                </span>
              )}
              {task.assignees.map(a => (
                <span key={a.contact_id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-800 px-2 py-0.5 text-xs border border-indigo-100">
                  <Users className="h-3 w-3" /> Bearbeiter: {personName(a.contact) || 'Unbekannt'}
                </span>
              ))}
            </div>

            {/* Zeile: erstellt am, Budget, Zeiten */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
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
              <span>erstellt am {fmtDateTimeDE(task.created_at)}</span>
              {task.follow_up_date && (
                <span>Wiedervorlage: <span className={!task.is_done && isPastDate(task.follow_up_date) ? 'font-semibold text-red-600' : 'text-gray-700'}>{fmtDateDE(task.follow_up_date)}</span></span>
              )}
              {!isInfoTask && (
                <>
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
                </>
              )}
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

        {showTimes && !isInfoTask && (
          <div className="mt-3 rounded-md bg-gray-50 border border-gray-200 divide-y">
            {/* Gesamtsumme oben, damit man bei vielen Zeiten nicht scrollen muss */}
            <div className="px-3 py-2 text-sm font-medium text-gray-800 flex items-center justify-between gap-2">
              <span>Gesamt</span>
              <span className="flex items-center gap-3">
                {fmtHours(total)}
                {canRecord && (
                  <Button type="button" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onRecord}>
                    <Plus className="h-3.5 w-3.5" /> Erfassen
                  </Button>
                )}
              </span>
            </div>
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
          </div>
        )}
      </CardContent>
    </Card>
  )
}
