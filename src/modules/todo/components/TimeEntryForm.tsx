import { useEffect, useState } from 'react'
import { Loader2, Save, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useEmployeeContacts } from '@/hooks/useContacts'
import AttachmentsField from './AttachmentsField'
import {
  useSaveTodoEntry, useAddTodoAttachments, useDeleteTodoAttachment,
  firstLine, fmtHour, fmtHours, personName, todayIso,
  type TodoTask, type TodoTimeEntry,
} from '../hooks'

type Props = {
  tasks: TodoTask[]
  /** null = neue Zeit erfassen */
  entry: TodoTimeEntry | null
  presetTaskId?: string
  isAdmin: boolean
  myContactId: string | null
  onDone: () => void
}

const FROM_HOURS = Array.from({ length: 24 }, (_, i) => i)       // 0–23
const selectCls = 'w-full rounded-md border border-input bg-background px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-70'

export default function TimeEntryForm({ tasks, entry, presetTaskId, isAdmin, myContactId, onDone }: Props) {
  const { data: employees = [] } = useEmployeeContacts()
  const save = useSaveTodoEntry()
  const addAtt = useAddTodoAttachments()
  const delAtt = useDeleteTodoAttachment()

  const [taskId, setTaskId] = useState(entry?.task_id ?? presetTaskId ?? '')
  const [workerId, setWorkerId] = useState(entry?.worker_contact_id ?? myContactId ?? '')
  const [date, setDate] = useState(entry?.work_date ?? todayIso())
  const [from, setFrom] = useState<number>(entry?.hour_from ?? new Date().getHours())
  const [to, setTo] = useState<number>(entry?.hour_to ?? new Date().getHours() + 1)
  const [notes, setNotes] = useState(entry?.notes ?? '')
  const [pending, setPending] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)

  // Standard-Erfassender nachträglich setzen, sobald der eigene Kontakt geladen ist
  useEffect(() => {
    if (!entry && !workerId && myContactId) setWorkerId(myContactId)
  }, [myContactId, entry, workerId])
  useEffect(() => { if (!entry && presetTaskId) setTaskId(presetTaskId) }, [presetTaskId, entry])

  const selectableTasks = tasks.filter(t => !t.is_done || t.id === taskId)
  const workerKnown = employees.some(e => e.id === workerId)
  const workerLabel = (id: string) =>
    personName(employees.find(e => e.id === id)) || (entry?.worker && entry.worker.id === id ? personName(entry.worker) : '')
    || (id === myContactId ? 'Ich' : 'Unbekannt')

  const setFromSafe = (h: number) => {
    setFrom(h)
    if (to <= h) setTo(Math.min(24, h + 1))
  }

  const handleSave = async () => {
    setError(null)
    if (!taskId) { setError('Bitte eine Aufgabe auswählen.'); return }
    if (!workerId) { setError('Es ist kein Erfassender gesetzt. Dem Benutzer muss in „Nutzer & Rechte“ ein Mitarbeiter-Kontakt zugeordnet sein.'); return }
    if (!date) { setError('Bitte einen Tag wählen.'); return }
    if (to <= from) { setError('„Bis“ muss nach „Von“ liegen.'); return }
    try {
      await save.mutateAsync({
        id: entry?.id, task_id: taskId, worker_contact_id: workerId,
        work_date: date, hour_from: from, hour_to: to, notes, files: entry ? undefined : pending,
      })
      setPending([])
      onDone()
    } catch (e: any) {
      setError(e?.message ?? 'Speichern fehlgeschlagen')
    }
  }

  const handleAddFiles = async (files: File[]) => {
    if (!entry) { setPending(p => [...p, ...files]); return }
    setError(null)
    try { await addAtt.mutateAsync({ entryId: entry.id, files }) }
    catch (e: any) { setError(e?.message ?? 'Upload fehlgeschlagen') }
  }

  return (
    <div className="rounded-lg border border-blue-300 bg-white p-3 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-blue-700">{entry ? 'Zeit bearbeiten' : 'Zeit erfassen'}</span>
        {(
          <button type="button" onClick={onDone} className="p-1 rounded hover:bg-gray-100 text-gray-500" title="Abbrechen">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label className="text-xs text-gray-500">Aufgabe *</Label>
          <select className={`mt-1 ${selectCls}`} value={taskId} onChange={e => setTaskId(e.target.value)}>
            <option value="">— Aufgabe auswählen —</option>
            {selectableTasks.map(t => (
              <option key={t.id} value={t.id}>{firstLine(t.description, 70)}</option>
            ))}
          </select>
        </div>

        <div>
          <Label className="text-xs text-gray-500">Erfassender</Label>
          <select
            className={`mt-1 ${selectCls}`}
            value={workerId}
            disabled={!isAdmin}
            onChange={e => setWorkerId(e.target.value)}
          >
            {!workerId && <option value="">— kein Kontakt zugeordnet —</option>}
            {workerId && !workerKnown && <option value={workerId}>{workerLabel(workerId)}</option>}
            {(isAdmin ? employees : employees.filter(e => e.id === workerId)).map(e => (
              <option key={e.id} value={e.id}>{personName(e)}</option>
            ))}
          </select>
          {!isAdmin && <p className="mt-0.5 text-[11px] text-gray-400">Zeiten für andere erfassen nur Admins.</p>}
        </div>

        <div>
          <Label className="text-xs text-gray-500">Tag *</Label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className={`mt-1 ${selectCls}`} />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <div>
            <Label className="text-xs text-gray-500">Von (volle Stunde)</Label>
            <select className={`mt-1 ${selectCls}`} value={from} onChange={e => setFromSafe(Number(e.target.value))}>
              {FROM_HOURS.map(h => <option key={h} value={h}>{fmtHour(h)}</option>)}
            </select>
          </div>
          <div>
            <Label className="text-xs text-gray-500">Bis (volle Stunde)</Label>
            <select className={`mt-1 ${selectCls}`} value={to} onChange={e => setTo(Number(e.target.value))}>
              {Array.from({ length: 24 - from }, (_, i) => from + 1 + i).map(h => (
                <option key={h} value={h}>{fmtHour(h)}</option>
              ))}
            </select>
          </div>
          <p className="col-span-2 -mt-1 text-xs text-gray-500">Dauer: <span className="font-medium text-gray-800">{fmtHours(to - from)}</span></p>
        </div>

        <div className="sm:col-span-2">
          <Label className="text-xs text-gray-500">Bemerkungen</Label>
          <textarea
            value={notes}
            rows={2}
            onChange={e => setNotes(e.target.value)}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="sm:col-span-2">
          <Label className="text-xs text-gray-500">Dateianhänge</Label>
          <div className="mt-1">
            <AttachmentsField
              attachments={entry?.attachments ?? []}
              pending={pending}
              canEdit
              busy={addAtt.isPending}
              onAddFiles={handleAddFiles}
              onRemovePending={i => setPending(p => p.filter((_, idx) => idx !== i))}
              onRemoveAttachment={att => delAtt.mutate(att, { onError: (e: any) => setError(e?.message ?? 'Löschen fehlgeschlagen') })}
            />
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>Abbrechen</Button>
        <Button type="button" size="sm" className="gap-1.5" onClick={handleSave} disabled={save.isPending}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {entry ? 'Änderung speichern' : 'Zeit speichern'}
        </Button>
      </div>
    </div>
  )
}
