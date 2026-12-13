import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getCurrentUserName } from '@/modules/properties/hooks/useProperties'
import { useMyRoleName, useMyContact, useMyProfile } from '@/hooks/usePermissions'

// ─── Typen ───────────────────────────────────────────────────────────────────────────────

export type TodoAttachment = {
  id: string
  task_id: string | null
  time_entry_id: string | null
  file_name: string
  storage_path: string
  mime_type: string | null
  size_bytes: number | null
  created_at: string
}

export type TodoContact = { id: string; first_name: string | null; last_name: string | null }

export type TodoTask = {
  id: string
  description: string
  hours_budget: number | null
  is_done: boolean
  created_by_user_id: string | null
  created_by_name: string | null
  created_at: string
  assignees: { contact_id: string; contact: TodoContact | null }[]
  attachments: TodoAttachment[]
}

export type TodoTimeEntry = {
  id: string
  task_id: string
  worker_contact_id: string
  work_date: string          // yyyy-mm-dd
  hour_from: number          // 0–23
  hour_to: number            // 1–24
  notes: string | null
  created_by_user_id: string | null
  created_at: string
  worker: TodoContact | null
  attachments: TodoAttachment[]
}

const BUCKET = 'todo-files'

// ─── Hilfsfunktionen ─────────────────────────────────────────────────────────────────────

export const personName = (c?: { first_name: string | null; last_name: string | null } | null) =>
  c ? [c.first_name, c.last_name].filter(Boolean).join(' ') : ''

export const entryHours = (e: Pick<TodoTimeEntry, 'hour_from' | 'hour_to'>) => e.hour_to - e.hour_from

export const fmtHour = (h: number) => `${String(h).padStart(2, '0')}:00`

export const fmtHours = (h: number) =>
  `${h.toLocaleString('de-DE', { maximumFractionDigits: 2 })} h`

export const fmtDateDE = (iso: string) => {
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso)
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
}

export const fmtDateTimeDE = (iso: string) =>
  new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Erste Zeile, höchstens n Zeichen; bei Kürzung mit „…“ */
export const shortText = (s: string, n = 20) => {
  const line = (s ?? '').split('\n')[0].trim()
  return line.length > n ? `${line.slice(0, n)}…` : line
}

export const firstLine = (s: string, max = 60) => {
  const line = (s ?? '').split('\n')[0].trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

// ─── Zugriff ─────────────────────────────────────────────────────────────────────────────

/** Rechte im ToDo-Modul (UI). Die Datenbank erzwingt dieselben Regeln per RLS. */
export function useTodoAccess() {
  const { data: role } = useMyRoleName()
  const { data: myContact } = useMyContact()
  const { data: profile } = useMyProfile()

  const isAdmin = role === 'Super-Admin' || role === 'Admin'
  const isManager = isAdmin || role === 'Manager'
  const canWrite = isManager || role === 'Mitarbeiter'
  const canRead = !!role && role !== 'Saunameister'
  const myUserId = profile?.id ?? null
  const myContactId = myContact?.id ?? null

  return {
    role, canRead, canWrite, isAdmin, isManager, myUserId, myContactId,
    canEditTask: (t: Pick<TodoTask, 'created_by_user_id'>) =>
      isManager || (canWrite && !!myUserId && t.created_by_user_id === myUserId),
    canEditEntry: (e: Pick<TodoTimeEntry, 'worker_contact_id'>) =>
      isAdmin || (canWrite && !!myContactId && e.worker_contact_id === myContactId),
  }
}

// ─── Abfragen ────────────────────────────────────────────────────────────────────────────

export function useTodoTasks() {
  return useQuery({
    queryKey: ['todo_tasks'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('todo_tasks')
        .select(`
          *,
          assignees:todo_task_assignees(contact_id, contact:contacts(id, first_name, last_name)),
          attachments:todo_attachments(*)
        `)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as TodoTask[]
    },
  })
}

export function useTodoTimeEntries() {
  return useQuery({
    queryKey: ['todo_entries'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('todo_time_entries')
        .select(`
          *,
          task:todo_tasks!inner(id, is_active),
          worker:contacts!worker_contact_id(id, first_name, last_name),
          attachments:todo_attachments(*)
        `)
        .eq('task.is_active', true)
        .order('work_date', { ascending: false })
        .order('hour_from', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as TodoTimeEntry[]
    },
  })
}

// ─── Dateien ─────────────────────────────────────────────────────────────────────────────

const safeFileName = (name: string) => name.replace(/[^\w.\-]+/g, '_').slice(-120) || 'datei'

async function uploadFiles(parent: { task?: string; entry?: string }, files: File[]) {
  const errors: string[] = []
  const kind = parent.task ? 'task' : 'entry'
  const parentId = (parent.task ?? parent.entry)!
  for (const file of files) {
    const path = `${kind}/${parentId}/${crypto.randomUUID()}-${safeFileName(file.name)}`
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type || undefined,
    })
    if (upErr) { errors.push(`${file.name}: ${upErr.message}`); continue }
    const { error: rowErr } = await supabase.from('todo_attachments').insert({
      task_id: parent.task ?? null,
      time_entry_id: parent.entry ?? null,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type || null,
      size_bytes: file.size,
    })
    if (rowErr) {
      await supabase.storage.from(BUCKET).remove([path])
      errors.push(`${file.name}: ${rowErr.message}`)
    }
  }
  if (errors.length) throw new Error(`Anhänge konnten nicht gespeichert werden – ${errors.join('; ')}`)
}

export async function openTodoAttachment(att: TodoAttachment) {
  const { data, error } = await supabase.storage.from(BUCKET)
    .createSignedUrl(att.storage_path, 300, { download: att.file_name })
  if (error || !data?.signedUrl) throw error ?? new Error('Datei nicht verfügbar')
  window.open(data.signedUrl, '_blank', 'noopener')
}

export function useAddTodoAttachments() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ taskId, entryId, files }: { taskId?: string; entryId?: string; files: File[] }) => {
      await uploadFiles({ task: taskId, entry: entryId }, files)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['todo_tasks'] })
      qc.invalidateQueries({ queryKey: ['todo_entries'] })
    },
  })
}

export function useDeleteTodoAttachment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (att: TodoAttachment) => {
      await supabase.storage.from(BUCKET).remove([att.storage_path])
      const { error } = await supabase.from('todo_attachments').delete().eq('id', att.id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['todo_tasks'] })
      qc.invalidateQueries({ queryKey: ['todo_entries'] })
    },
  })
}

// ─── Aufgaben speichern / löschen ────────────────────────────────────────────────────────

export function useSaveTodoTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: {
      id?: string
      description: string
      hours_budget: number | null
      is_done: boolean
      assigneeIds: string[]
      files?: File[]
    }) => {
      let taskId = p.id
      if (taskId) {
        const { error } = await supabase.from('todo_tasks').update({
          description: p.description,
          hours_budget: p.hours_budget,
          is_done: p.is_done,
          updated_at: new Date().toISOString(),
        }).eq('id', taskId)
        if (error) throw error
      } else {
        const { data: { user } } = await supabase.auth.getUser()
        const name = await getCurrentUserName()
        const { data, error } = await supabase.from('todo_tasks').insert({
          description: p.description,
          hours_budget: p.hours_budget,
          is_done: p.is_done,
          created_by_user_id: user?.id ?? null,
          created_by_name: name,
        }).select('id').single()
        if (error) throw error
        taskId = data.id as string
      }

      // Zuständige abgleichen
      const { data: current, error: curErr } = await supabase
        .from('todo_task_assignees').select('contact_id').eq('task_id', taskId)
      if (curErr) throw curErr
      const have = new Set((current ?? []).map(r => r.contact_id as string))
      const want = new Set(p.assigneeIds)
      const toRemove = [...have].filter(id => !want.has(id))
      const toAdd = [...want].filter(id => !have.has(id))
      if (toRemove.length) {
        const { error } = await supabase.from('todo_task_assignees')
          .delete().eq('task_id', taskId).in('contact_id', toRemove)
        if (error) throw error
      }
      if (toAdd.length) {
        const { error } = await supabase.from('todo_task_assignees')
          .insert(toAdd.map(contact_id => ({ task_id: taskId, contact_id })))
        if (error) throw error
      }

      if (p.files?.length) await uploadFiles({ task: taskId }, p.files)
      return taskId as string
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['todo_tasks'] }),
  })
}

export function useDeleteTodoTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      // Soft-Delete: Zeiten bleiben in der Datenbank erhalten, werden aber ausgeblendet
      const { error } = await supabase.from('todo_tasks').update({ is_active: false }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['todo_tasks'] })
      qc.invalidateQueries({ queryKey: ['todo_entries'] })
    },
  })
}

// ─── Zeiteinträge speichern / löschen ────────────────────────────────────────────────────

export function useSaveTodoEntry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: {
      id?: string
      task_id: string
      worker_contact_id: string
      work_date: string
      hour_from: number
      hour_to: number
      notes: string
      files?: File[]
    }) => {
      let entryId = p.id
      const row = {
        task_id: p.task_id,
        worker_contact_id: p.worker_contact_id,
        work_date: p.work_date,
        hour_from: p.hour_from,
        hour_to: p.hour_to,
        notes: p.notes.trim() || null,
      }
      if (entryId) {
        const { error } = await supabase.from('todo_time_entries')
          .update({ ...row, updated_at: new Date().toISOString() }).eq('id', entryId)
        if (error) throw error
      } else {
        const { data: { user } } = await supabase.auth.getUser()
        const { data, error } = await supabase.from('todo_time_entries')
          .insert({ ...row, created_by_user_id: user?.id ?? null }).select('id').single()
        if (error) throw error
        entryId = data.id as string
      }
      if (p.files?.length) await uploadFiles({ entry: entryId }, p.files)
      return entryId as string
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['todo_entries'] }),
  })
}

export function useDeleteTodoEntry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (entry: TodoTimeEntry) => {
      const paths = entry.attachments.map(a => a.storage_path)
      if (paths.length) await supabase.storage.from(BUCKET).remove(paths)
      const { error } = await supabase.from('todo_time_entries').delete().eq('id', entry.id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['todo_entries'] }),
  })
}
