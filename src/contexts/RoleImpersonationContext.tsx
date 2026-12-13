import { createContext, useContext, useState } from 'react'

/**
 * Mögliche Rollen, die zur Vorschau eingenommen werden können.
 * null = eigene echte Rolle (kein Override).
 */
export type ImpersonatedRole = 'Admin' | 'Manager' | 'Lesezugriff' | 'Saunameister' | 'Mitarbeiter' | null

/** Simulierte Permissions je nach Vorschau-Rolle */
export const ROLE_PERMISSIONS: Record<
  Exclude<ImpersonatedRole, null>,
  { isSuperAdmin: boolean; isAdmin: boolean; canWrite: boolean }
> = {
  Admin:         { isSuperAdmin: false, isAdmin: true,  canWrite: true  },
  Manager:       { isSuperAdmin: false, isAdmin: false, canWrite: true  },
  Lesezugriff:   { isSuperAdmin: false, isAdmin: false, canWrite: false },
  Saunameister:  { isSuperAdmin: false, isAdmin: false, canWrite: true  },
  Mitarbeiter:   { isSuperAdmin: false, isAdmin: false, canWrite: false },
}

interface RoleImpersonationContextType {
  impersonatedRole: ImpersonatedRole
  setImpersonatedRole: (role: ImpersonatedRole) => void
}

const RoleImpersonationContext = createContext<RoleImpersonationContextType>({
  impersonatedRole: null,
  setImpersonatedRole: () => {},
})

export function RoleImpersonationProvider({ children }: { children: React.ReactNode }) {
  const [impersonatedRole, setImpersonatedRole] = useState<ImpersonatedRole>(null)
  return (
    <RoleImpersonationContext.Provider value={{ impersonatedRole, setImpersonatedRole }}>
      {children}
    </RoleImpersonationContext.Provider>
  )
}

export function useRoleImpersonation() {
  return useContext(RoleImpersonationContext)
}
