import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export type DraftKind = 'usage' | 'group'

export type DraftContent = {
  contactId: string
  subjectLine2: string
  serviceFrom: string
  serviceTo: string
  notes: string
  klauselnActive: boolean
  klauselIds: string[]
  items: Array<{
    description: string
    quantity: string
    gross_unit_price: string
    vat_rate: string
    article_id: string | null
  }>
}

export type DocumentDraft = {
  id: string
  usage_id: string | null
  group_usage_id: string | null
  content: DraftContent
  updated_by_name: string | null
  updated_at: string
}

const ownerColumn = (kind: DraftKind) => (kind === 'usage' ? 'usage_id' : 'group_usage_id')

export function useDocumentDraft(kind: DraftKind, ownerId: string | undefined) {
  return useQuery({
    queryKey: ['document_draft', kind, ownerId],
    enabled: !!ownerId,
    queryFn: async (): Promise<DocumentDraft | null> => {
      const { data, error } = await supabase
        .from('document_drafts')
        .select('*')
        .eq(ownerColumn(kind), ownerId!)
        .maybeSingle()
      if (error) throw error
      return (data as DocumentDraft) ?? null
    },
  })
}

export function useSaveDocumentDraft() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ kind, ownerId, content }: { kind: DraftKind; ownerId: string; content: DraftContent }) => {
      const { data: { user } } = await supabase.auth.getUser()
      const { data: profile } = await supabase
        .from('user_profiles').select('first_name, last_name, display_name')
        .eq('id', user?.id).maybeSingle()
      const name = profile?.display_name
        || [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')
        || user?.email || 'Unbekannt'
      const col = ownerColumn(kind)
      const { error } = await supabase
        .from('document_drafts')
        .upsert(
          { [col]: ownerId, content, updated_by_name: name, updated_at: new Date().toISOString() },
          { onConflict: col },
        )
      if (error) throw error
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['document_draft', v.kind, v.ownerId] }),
  })
}
