import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Clock, Loader2, Pencil, Save, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import AttachmentsField from './AttachmentsField'
import EmployeePicker from './EmployeePicker'
import LinkPicker from './LinkPicker'
import { useMyContact } from '@/hooks/usePermissions'
import {
  useSaveTodoTask, useDeleteTodoTask, useAddTodoAttachments, useDeleteTodoAttachment,
  entryHours, fmtDateDE, fmtDateTimeDE, fmtHour, fmtHours, personName, todayIso, isPastDate,
  type TodoLink, type TodoTask, type TodoTimeEntry,
} from '../hooks'

type Props = {
  /** null = neue Aufgabe */
  task: TodoTask | null
  entries: TodoTimeEntry[]
  canEdit: boolean
  canEditEntry: (e: TodoTimeEntry) => boolean
  onEditEntry: (e: TodoTimeEntry) => void
  /** Wird nach dem Anlegen bzw. beim Abbrechen einer neuen Aufgabe aufgerufen */
  onClose?: () => void
  highlight?: boolean
  openTimesInitially?: boolean
  /** Vorausgewählte Verknüpfung bei einer neuen Aufgabe (z. B. aus einer Nutzung heraus) */
  presetLink?: TodoLink | null
}

const taskLinkValue = (t: TodoTask | null): TodoLink | null =>
  t?.unit_id ? { kind: 'unit', id: t.unit_id }
  : t?.usage_id ? { kind: 'usage', id: t.usage_id }
  : t?.group_usage_id ? { kind: 'group', id: t.group_usage_id }
  : null
const linkSig = (l: TodoLink | null) => (l ? `${l.kind}:${l.id}` : '')

const toBudgetString = (n: number | null | undefined) => (n == null ? '' : String(n))

export default function TaskCard({
  task, entries, canEdit, canEditEntry, onEditEntry, onClose, highlight, openTimesInitially, presetLink,
}: Props) {
  const isNew = !task
  const save = useSaveTodoTask()
  const del = useDeleteTodoTask()
  const addAtt = useAddTodoAttachments()
  const delAtt = useDeleteTodoAttachment()
  const rootRef = useRef<HTMLDivElement>(null)
  const { data: myContact } = useMyContact()
  const assigneeTouched = useRef(false)

  const [description, setDescription] = useState(task?.description ?? '')
  const [budget, setBudget] = useState(toBudgetString(task?.hours_budget))
  const [isDone, setIsDone] = useState(task?.is_done ?? false)
  const [followUp, setFollowUp] = useState(task ? (task.follow_up_date ?? '') : todayIso())
  const [assigneeIds, setAssigneeIds] = useState<string[]>(task?.assignees.map(a => a.contact_id) ?? [])
  const [link, setLink] = useState<TodoLink | null>(taskLinkValue(task) ?? presetLink ?? null)
  const [pending, setPending] = useState<File[]>([])
  const [showTimes, setShowTimes] = useState(!!openTimesInitially)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Serverstand übernehmen, solange nichts lokal geändert wurde
  const serverSig = task
    ? JSON.stringify([task.description, task.hours_budget, task.is_done, task.follow_up_date, task.assignees.map(a => a.contact_id).sort(), linkSig(taskLinkValue(task))])
    : ''
  const dirty = isNew
    ? true
    : description !== task.description
      || budget !== toBudgetString(task.hours_budget)
      || isDone !== task.is_done
      || followUp !== (task.follow_up_date ?? '')
      || JSON.stringify([...assigneeIds].sort()) !== JSON.stringify(task.assignees.map(a => a.contact_id).sort())
      || linkSig(link) !== linkSig(taskLinkValue(task))

  const wasDirty = useRef(false)
  wasDirty.current = dirty
  useEffect(() => {
    if (!task || wasDirty.current) return
    setDescription(task.description)
    setBudget(toBudgetString(task.hours_budget))
    setIsDone(task.is_done)
    setFollowUp(task.follow_up_date ?? '')
    setAssigneeIds(task.assignees.map(a => a.contact_id))
    setLink(taskLinkValue(task))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverSig])

  // Neue Aufgabe: Standard-Bearbeiter ist der Ersteller (solange die Auswahl nicht angefasst wurde)
  useEffect(() => {
    if (isNew && myContact?.id && !assigneeTouched.current) setAssigneeIds([myContact.id])
  }, [isNew, myContact?.id])

  useEffect(() => { if (openTimesInitially) setShowTimes(true) }, [openTimesInitially])
  useEffect(() => {
    if (highlight) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlight])

  const totalHours = entries.reduce((s, e) => s + entryHours(e), 0)
  const budgetNum = task?.hours_budget ?? null
  const overBudget = budgetNum != null && totalHours > budgetNum
  const sortedEntries = [...entries].sort((a, b) =>
    a.work_date === b.work_date ? b.hour_from - a.hour_from : b.work_date.localeCompare(a.work_date))

  const knownNames: Record<string, string> = {}
  task?.assignees.forEach(a => { if (a.contact) knownNames[a.contact_id] = personName(a.contact) })
  if (myContact?.id) knownNames[myContact.id] = personName(myContact)

  const handleSave = async () => {
    setError(null)
    if (!description.trim()) { setError('Bitte eine Aufgabe eingeben.'); return }
    const b = budget.trim() === '' ? null : parseFloat(budget.replace(',', '.'))
    if (b != null && (isNaN(b) || b < 0)) { setError('Stundenbudget ungültig.'); return }
    try {
      await save.mutateAsync({
        id: task?.id,
        description: description.trim(),
        hours_budget: b,
        is_done: isDone,
        follow_up_date: followUp || null,
        assigneeIds,
        link,
        files: isNew ? pending : undefined,
      })
      setPending([])
      onClose?.()
    } catch (e: any) {
      setError(e?.message ?? 'Speichern fehlgeschlagen')
    }
  }

  const handleAddFiles = async (files: File[]) => {
    if (isNew) { setPending(p => [...p, ...files]); return }
    setError(null)
    try { await addAtt.mutateAsync({ taskId: task!.id, files }) }
    catch (e: any) { setError(e?.message ?? 'Upload fehlgeschlagen') }
  }

  return (
    <div
      ref={rootRef}
      id={task ? `task-${task.id}` : undefined}
      className={`rounded-lg border p-3 space-y-3 bg-white ${
        highlight ? 'border-blue-500 ring-2 ring-blue-200' : isNew ? 'border-blue-300' : 'border-gray-300'
      } ${task?.is_done && !dirty ? 'opacity-75' : ''}`}
    >
      {/* Kopf: Ersteller / erstellt am / erledigt */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
        {isNew ? (
          <span className="font-medium text-blue-700">Neue Aufgabe</span>
        ) : (
          <>
            <span>Ersteller: <span className="text-gray-800 font-medium">{task!.created_by_name ?? '–'}</span></span>
            <span>erstellt am <span className="text-gray-800">{fmtDateTimeDE(task!.created_at)}</span></span>
          </>
        )}
        <label className="inline-flex items-center gap-1.5">
          Wiedervorlage
          <input
            type="date"
            value={followUp}
            disabled={!canEdit}
            onChange={e => setFollowUp(e.target.value)}
            className={`rounded-md border border-input bg-background px-1.5 py-0.5 text-xs ${!isDone && isPastDate(followUp) ? 'font-semibold text-red-600' : 'text-gray-800'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70`}
          />
        </label>
        <label className={`ml-auto inline-flex items-center gap-1.5 text-sm ${canEdit ? 'cursor-pointer' : ''}`}>
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={isDone}
            disabled={!canEdit}
            onChange={e => setIsDone(e.target.checked)}
          />
          Erledigt
        </label>
      </div>

      {/* Aufgabe */}
      <textarea
        value={description}
        disabled={!canEdit}
        rows={2}
        placeholder="Aufgabe beschreiben…"
        onChange={e => setDescription(e.target.value)}
        onInput={e => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }}
        ref={el => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` } }}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70 disabled:cursor-not-allowed"
      />

      <div className="grid gap-3 sm:grid-cols-2">
        {/* Für wen */}
        <div>
          <Label className="text-xs text-gray-500">Für wen</Label>
          <div className="mt-1">
            <EmployeePicker value={assigneeIds} onChange={ids => { assigneeTouched.current = true; setAssigneeIds(ids) }} disabled={!canEdit} knownNames={knownNames} />
          </div>
        </div>

        {/* Stundenbudget + gebuchte Zeit */}
        <div>
          <Label className="text-xs text-gray-500">Stundenbudget</Label>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input
              type="number" inputMode="decimal" min="0" step="0.25"
              value={budget}
              disabled={!canEdit}
              placeholder="ohne"
              onChange={e => setBudget(e.target.value)}
              className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-sm text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
            />
            <span className="text-sm text-gray-500">h</span>
            {!isNew && (
              <span className={`text-sm ${overBudget ? 'font-semibold text-red-600' : 'text-gray-700'}`} title="bisher gebuchte Zeit">
                Gebucht: {fmtHours(totalHours)}
                {budgetNum != null && ` von ${fmtHours(budgetNum)}`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Verknüpfung mit Einheit / Nutzung / Gastro-Event */}
      <div>
        <Label className="text-xs text-gray-500">Verknüpfung</Label>
        <div className="mt-1">
          <LinkPicker value={link} onChange={setLink} task={task} disabled={!canEdit} />
        </div>
      </div>

      {/* Dateianhänge */}
      <div>
        <Label className="text-xs text-gray-500">Dateianhänge</Label>
        <div className="mt-1">
          <AttachmentsField
            attachments={task?.attachments ?? []}
            pending={pending}
            canEdit={canEdit}
            busy={addAtt.isPending}
            onAddFiles={handleAddFiles}
            onRemovePending={i => setPending(p => p.filter((_, idx) => idx !== i))}
            onRemoveAttachment={att => delAtt.mutate(att, { onError: (e: any) => setError(e?.message ?? 'Löschen fehlgeschlagen') })}
          />
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* Aktionen */}
      <div className="flex flex-wrap items-center gap-2">
        {!isNew && (
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setShowTimes(s => !s)}>
            {showTimes ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <Clock className="h-4 w-4" /> Zeiten ({entries.length})
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {onClose && (
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>{isNew || dirty ? 'Abbrechen' : 'Schließen'}</Button>
          )}
          {canEdit && dirty && (
            <Button type="button" size="sm" className="gap-1.5" onClick={handleSave} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isNew ? 'Aufgabe anlegen' : 'Speichern'}
            </Button>
          )}
          {canEdit && !isNew && (
            confirmDelete ? (
              <span className="inline-flex items-center gap-1">
                <Button type="button" variant="destructive" size="sm" disabled={del.isPending}
                  onClick={() => del.mutate(task!.id, { onError: (e: any) => setError(e?.message ?? 'Löschen fehlgeschlagen') })}>
                  Wirklich löschen
                </Button>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => setConfirmDelete(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </span>
            ) : (
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Aufgabe löschen" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="h-4 w-4 text-red-400" />
              </Button>
            )
          )}
        </div>
      </div>

      {/* Zeiten dieser Aufgabe, chronologisch */}
      {showTimes && !isNew && (
        <div className="rounded-md bg-gray-50 border border-gray-200 divide-y">
          {sortedEntries.length === 0 && (
            <p className="px-3 py-2 text-sm text-gray-400">Noch keine Zeiten gebucht</p>
          )}
          {sortedEntries.map(e => (
            <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm">
              <span className="font-medium text-gray-800">{fmtDateDE(e.work_date)}</span>
              <span className="text-gray-600">{fmtHour(e.hour_from)}–{fmtHour(e.hour_to)}</span>
              <span className="text-gray-500">({fmtHours(entryHours(e))})</span>
              <span className="text-indigo-800">{personName(e.worker) || '–'}</span>
              {e.notes && <span className="basis-full text-xs text-gray-500 whitespace-pre-line">{e.notes}</span>}
              {canEditEntry(e) && (
                <button type="button" title="Zeit bearbeiten" onClick={() => onEditEntry(e)}
                  className="ml-auto p-1 rounded hover:bg-gray-200 text-gray-500">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          {sortedEntries.length > 0 && (
            <div className="px-3 py-2 text-sm font-medium text-gray-800 flex justify-between">
              <span>Gesamt</span><span>{fmtHours(totalHours)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
