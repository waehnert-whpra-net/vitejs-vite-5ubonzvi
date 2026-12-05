import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export function usePermissions() {
  return useQuery({
    queryKey: ['permissions'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_permissions')
      if (error) throw error
      return data as Record<string, {
        can_read: boolean
        can_write: boolean
        can_delete: boolean
      }>
    }
  })
}

export function useIsAdmin() {
  const { data: permissions } = usePermissions()
  return permissions?.contacts?.can_delete === true
}

// Darf Stammdaten (Einheiten, Nutzungen, Kontakte) bearbeiten.
// Admin (can_delete) UND Manager (can_write ohne can_delete) → true
export function useCanWrite() {
  const { data: permissions } = usePermissions()
  return !!(permissions?.contacts?.can_write || permissions?.contacts?.can_delete)
}

export function useIsSuperAdmin() {
  return useQuery({
    queryKey: ['is_super_admin'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role:roles(name)')
        .eq('user_id', (await supabase.auth.getUser()).data.user?.id)
        .maybeSingle()
      if (error) throw error
      return (data?.role as any)?.name === 'Super-Admin'
    }
  })
}

// Name der Rolle des aktuellen Nutzers (z. B. "Manager"), null wenn keine Rolle vergeben ist.
export function useMyRoleName() {
  return useQuery({
    queryKey: ['my_role_name'],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) return null

      const { data, error } = await supabase
        .from('user_roles')
        .select('role:roles(name)')
        .eq('user_id', userData.user.id)
        .limit(1)
      if (error) throw error
      return ((data?.[0] as any)?.role?.name as string | undefined) ?? null
    }
  })
}

// Prüft, ob dem aktuellen Nutzer überhaupt eine Rolle zugewiesen ist.
// Neu registrierte Nutzer haben noch keine Rolle -> nur Dashboard sichtbar.
export function useHasRole() {
  return useQuery({
    queryKey: ['has_role'],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) return false

      const { data, error } = await supabase
        .from('user_roles')
        .select('id')
        .eq('user_id', userData.user.id)
        .maybeSingle()
      if (error) throw error
      return !!data
    }
  })
}
