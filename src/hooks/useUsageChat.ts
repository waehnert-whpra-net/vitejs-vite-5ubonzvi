import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getCurrentUserName } from '@/modules/properties/hooks/useProperties'

export type ChatAttachment = {
  id: string
  entry_id: string
  file_name: string
  storage_path: string
  mime_type: string | null
  size_bytes: number | null
}

export type ChatEntry = {
  id: string
  property_usage_id: string | null
  group_usage_id: string | null
  created_by_user_id: string | null
  created_by_name: string | null
  entry_at: string
  body_html: string
  created_at: string
  updated_at: string
  attachments: ChatAttachment[]
}

export type ChatTarget = { usageId?: string; groupId?: string }

const BUCKET = 'usage-chat'
const targetKey = (t: ChatTarget) => ['usage_chat', t.usageId ?? null, t.groupId ?? null]

function safeFileName(name: string) {
  return name.replace(/[^\w.\-]+/g, '_').slice(-120) || 'datei'
}

async function uploadFiles(entryId: string, files: File[]) {
  const errors: string[] = []
  for (const file of files) {
    const path = `${entryId}/${crypto.randomUUID()}-${safeFileName(file.name)}`
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type || undefined,
    })
    if (upErr) { errors.push(`${file.name}: ${upErr.message}`); continue }
    const { error: rowErr } = await supabase.from('usage_chat_attachments').insert({
      entry_id: entryId,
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

export function useChatEntries(target: ChatTarget) {
  const id = target.usageId ?? target.groupId
  return useQuery({
    queryKey: targetKey(target),
    enabled: !!id,
    queryFn: async () => {
      let q = supabase
        .from('usage_chat_entries')
        .select('*, attachments:usage_chat_attachments(*)')
        .order('entry_at', { ascending: true })
      q = target.usageId ? q.eq('property_usage_id', target.usageId) : q.eq('group_usage_id', target.groupId!)
      const { data, error } = await q
      if (error) throw error
      return (data ?? []) as ChatEntry[]
    },
  })
}

export function useAddChatEntry(target: ChatTarget) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ entryAt, bodyHtml, files }: { entryAt: string; bodyHtml: string; files: File[] }) => {
      const { data: { user } } = await supabase.auth.getUser()
      const name = await getCurrentUserName()
      const { data, error } = await supabase
        .from('usage_chat_entries')
        .insert({
          property_usage_id: target.usageId ?? null,
          group_usage_id: target.usageId ? null : (target.groupId ?? null),
          created_by_user_id: user?.id ?? null,
          created_by_name: name,
          entry_at: entryAt,
          body_html: bodyHtml,
        })
        .select('id')
        .single()
      if (error) throw error
      if (files.length) await uploadFiles(data.id, files)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: targetKey(target) }),
  })
}

export function useUpdateChatEntry(target: ChatTarget) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, entryAt, bodyHtml }: { id: string; entryAt: string; bodyHtml: string }) => {
      const { error } = await supabase
        .from('usage_chat_entries')
        .update({ entry_at: entryAt, body_html: bodyHtml, updated_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: targetKey(target) }),
  })
}

export function useDeleteChatEntry(target: ChatTarget) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (entry: ChatEntry) => {
      const paths = entry.attachments.map(a => a.storage_path)
      if (paths.length) await supabase.storage.from(BUCKET).remove(paths)
      const { error } = await supabase.from('usage_chat_entries').delete().eq('id', entry.id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: targetKey(target) }),
  })
}

export function useAddChatAttachments(target: ChatTarget) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ entryId, files }: { entryId: string; files: File[] }) => {
      await uploadFiles(entryId, files)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: targetKey(target) }),
  })
}

export function useDeleteChatAttachment(target: ChatTarget) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (att: ChatAttachment) => {
      await supabase.storage.from(BUCKET).remove([att.storage_path])
      const { error } = await supabase.from('usage_chat_attachments').delete().eq('id', att.id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: targetKey(target) }),
  })
}

/** Öffnet einen Anhang über eine kurzlebige signierte URL. */
export async function openChatAttachment(att: ChatAttachment) {
  const { data, error } = await supabase.storage.from(BUCKET)
    .createSignedUrl(att.storage_path, 300, { download: att.file_name })
  if (error || !data?.signedUrl) throw error ?? new Error('Datei nicht verfügbar')
  window.open(data.signedUrl, '_blank', 'noopener')
}
