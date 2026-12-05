import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export type Klausel = {
  id: string
  bezeichnung: string
  inhalt: string
  sort_order: number
  is_active: boolean
  created_at: string
}

export function useKlauseln() {
  return useQuery({
    queryKey: ['klauseln'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('klauseln')
        .select('*')
        .or('is_active.is.null,is_active.eq.true')
        .order('sort_order')
        .order('bezeichnung')
      if (error) throw error
      return data as Klausel[]
    },
  })
}

export function useKlausel(id: string) {
  return useQuery({
    queryKey: ['klausel', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('klauseln')
        .select('*')
        .eq('id', id)
        .single()
      if (error) throw error
      return data as Klausel
    },
    enabled: !!id,
  })
}

export function useSaveKlausel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (k: Partial<Klausel> & { id?: string }) => {
      if (k.id) {
        const { error } = await supabase.from('klauseln').update(k).eq('id', k.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('klauseln').insert(k)
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['klauseln'] }),
  })
}

export function useDeleteKlausel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('klauseln').update({ is_active: false }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['klauseln'] }),
  })
}

// ─── Document ↔ Klauseln Many-to-Many ────────────────────────────────────────

export function useDocumentKlauseln(documentId: string | undefined) {
  return useQuery({
    queryKey: ['document_klauseln', documentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('document_klauseln')
        .select('klausel_id, klauseln(id, bezeichnung, inhalt, sort_order)')
        .eq('document_id', documentId!)
      if (error) throw error
      return (data ?? []).map((r: any) => r.klauseln as Klausel)
    },
    enabled: !!documentId,
  })
}

export function useAddDocumentKlausel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ documentId, klauselId }: { documentId: string; klauselId: string }) => {
      const { error } = await supabase
        .from('document_klauseln')
        .insert({ document_id: documentId, klausel_id: klauselId })
      if (error) throw error
    },
    onSuccess: (_d, { documentId }) => {
      qc.invalidateQueries({ queryKey: ['document_klauseln', documentId] })
    },
  })
}

export function useRemoveDocumentKlausel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ documentId, klauselId }: { documentId: string; klauselId: string }) => {
      const { error } = await supabase
        .from('document_klauseln')
        .delete()
        .eq('document_id', documentId)
        .eq('klausel_id', klauselId)
      if (error) throw error
    },
    onSuccess: (_d, { documentId }) => {
      qc.invalidateQueries({ queryKey: ['document_klauseln', documentId] })
    },
  })
}

// ─── Utility: Klausel-IDs für mehrere Artikel auf einmal laden (kein Hook) ───

export async function fetchKlauselIdsForArticles(articleIds: string[]): Promise<string[]> {
  if (articleIds.length === 0) return []
  const { data, error } = await supabase
    .from('article_klauseln')
    .select('klausel_id')
    .in('article_id', articleIds)
  if (error) throw error
  return [...new Set((data ?? []).map((r: any) => r.klausel_id as string))]
}

// ─── Article ↔ Klauseln Many-to-Many ─────────────────────────────────────────

export function useArticleKlauseln(articleId: string | undefined) {
  return useQuery({
    queryKey: ['article_klauseln', articleId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('article_klauseln')
        .select('klausel_id, klauseln(id, bezeichnung, inhalt, sort_order)')
        .eq('article_id', articleId!)
      if (error) throw error
      return (data ?? []).map((r: any) => r.klauseln as Klausel)
    },
    enabled: !!articleId,
  })
}

export function useAddArticleKlausel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ articleId, klauselId }: { articleId: string; klauselId: string }) => {
      const { error } = await supabase
        .from('article_klauseln')
        .insert({ article_id: articleId, klausel_id: klauselId })
      if (error) throw error
    },
    onSuccess: (_d, { articleId }) => {
      qc.invalidateQueries({ queryKey: ['article_klauseln', articleId] })
    },
  })
}

export function useRemoveArticleKlausel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ articleId, klauselId }: { articleId: string; klauselId: string }) => {
      const { error } = await supabase
        .from('article_klauseln')
        .delete()
        .eq('article_id', articleId)
        .eq('klausel_id', klauselId)
      if (error) throw error
    },
    onSuccess: (_d, { articleId }) => {
      qc.invalidateQueries({ queryKey: ['article_klauseln', articleId] })
    },
  })
}
