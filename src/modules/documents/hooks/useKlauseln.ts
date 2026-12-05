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
