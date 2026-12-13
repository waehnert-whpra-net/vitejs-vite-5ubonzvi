import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useRoleImpersonation, ROLE_PERMISSIONS } from '@/contexts/RoleImpersonationContext'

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

/** Reale Super-Admin-Prüfung – nie von Rollenvorschau beeinflusst.
 *  Wird intern für den Rollenvorschau-Selector im Header verwendet. */
export function useRealIsSuperAdmin() {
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

export function useIsAdmin() {
  const { impersonatedRole } = useRoleImpersonation()
  const { data: permissions } = usePermissions()
  if (impersonatedRole) return ROLE_PERMISSIONS[impersonatedRole].isAdmin
  return permissions?.contacts?.can_delete === true
}

// Darf Stammdaten (Einheiten, Nutzungen, Kontakte) bearbeiten.
// Admin (can_delete) UND Manager (can_write ohne can_delete) → true
// Saunameister: kann schreiben (eigene Nutzungen), wird hier als true behandelt
export function useCanWrite() {
  const { impersonatedRole } = useRoleImpersonation()
  const { data: permissions } = usePermissions()
  const { data: roleName } = useMyRoleName()
  if (impersonatedRole) return ROLE_PERMISSIONS[impersonatedRole].canWrite
  // Echter Saunameister hat keine 'contacts'-Rechte, darf aber eigene Sauna-Nutzungen anlegen
  // (die Datenbank-Policies begrenzen das auf die Sauna-Einheit und eigene Datensätze).
  if (roleName === 'Saunameister') return true
  // Mitarbeiter: Einheiten, Nutzungen, Kalender nur lesen (ToDo-Rechte laufen separat im ToDo-Modul)
  if (roleName === 'Mitarbeiter') return false
  return !!(permissions?.contacts?.can_write || permissions?.contacts?.can_delete)
}

export function useIsSuperAdmin() {
  const { impersonatedRole } = useRoleImpersonation()
  const query = useRealIsSuperAdmin()
  if (impersonatedRole !== null) return { ...query, data: false }
  return query
}

/** Gibt true zurück wenn der aktuelle Nutzer (oder die simulierte Rolle) Saunameister ist */
export function useIsSaunameister() {
  const { data: roleName } = useMyRoleName()
  return roleName === 'Saunameister'
}

// Name der Rolle des aktuellen Nutzers (z. B. "Manager"), null wenn keine Rolle vergeben ist.
export function useMyRoleName() {
  const { impersonatedRole } = useRoleImpersonation()
  const query = useQuery({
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
  if (impersonatedRole !== null) return { ...query, data: impersonatedRole }
  return query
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

/** Profil des aktuell eingeloggten Nutzers (Name, E-Mail).
 *  Wird im Header für die Namensanzeige genutzt. */
export function useMyProfile() {
  return useQuery({
    queryKey: ['my_profile'],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return null
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('first_name, last_name, display_name')
        .eq('id', user.id)
        .maybeSingle()
      const displayName = profile?.display_name
        || [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')
        || user.user_metadata?.full_name
        || user.user_metadata?.name
        || null
      return {
        id: user.id,
        email: user.email ?? null,
        displayName,
        firstName: profile?.first_name ?? null,
        lastName: profile?.last_name ?? null,
      }
    }
  })
}


/** Eigener Kontakt des eingeloggten Nutzers (Zuordnung über die E-Mail-Adresse).
 *  Wird beim Saunameister als fester Verantwortlicher verwendet. */
export function useMyContact() {
  return useQuery({
    queryKey: ['my_contact'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_contact')
      if (error) throw error
      return (data ?? null) as { id: string; first_name: string | null; last_name: string | null } | null
    }
  })
}
