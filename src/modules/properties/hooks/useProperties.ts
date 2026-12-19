import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

/** Holt den Anzeigenamen des aktuell eingeloggten Benutzers */
export async function getCurrentUserName(): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser()
  const { data: profile } = await supabase
    .from('user_profiles').select('first_name, last_name, display_name')
    .eq('id', user?.id).maybeSingle()
  return profile?.display_name
    || [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')
    || user?.user_metadata?.full_name
    || user?.user_metadata?.name
    || 'Unbekannt'
}

export type PropertyArea = {
  id: string
  nr: number
  name: string
  is_outdoor: boolean
  symbol: string | null
  color: string | null
  description: string | null
  display_name: string | null
  is_active: boolean
  sort_order: number
}

export type PropertyUnit = {
  id: string
  nr: number | null
  name: string | null
  short_code: string | null
  short_code_old: string | null
  area_id: string
  location: string | null
  location_geo: string | null
  rental_period: string | null
  cleaning_status: string | null
  cleaning_cycle: string | null
  cleaning_notes: string | null
  rent_target: number | null
  daily_rate_per_person: number | null
  rent_calculated_weekly: number | null
  rent_total: number | null
  rent_cold: number | null
  operating_costs: number | null
  heating_costs: number | null
  land_price_share: number | null
  color: string | null
  rooms: number | null
  max_persons: number | null
  sqm_measured: number | null
  has_terrace: boolean
  has_garden: boolean
  is_rentable: boolean
  rooms_with_wc: number | null
  max_extra_beds: number | null
  max_users: number | null
  extra_beds_delivery: number | null
  extra_beds_couch: number | null
  magic_plan: string | null
  floor_plan: string | null
  created_at?: string
  updated_at?: string
  created_by_name?: string | null
  updated_by_name?: string | null
  notes: string | null
  document_folder: string | null
  rechnungstext: string | null
  klauseln: string | null
  article_id: string | null
  is_active: boolean
  area?: PropertyArea
}

export type PropertyUsage = {
  id: string
  nr: number | null
  unit_id: string | null
  contact_id: string | null
  is_unlimited: boolean
  rental_period: string | null
  date_from: string | null
  date_to: string | null
  rent_actual: number | null
  handover_date: string | null
  handover_time: string | null
  handover_notes: string | null
  handover_by_contact_id?: string | null
  return_date: string | null
  return_time: string | null
  return_notes: string | null
  return_by_contact_id?: string | null
  children_count: number
  adults_count: number
  extra_beds_count: number
  is_active: boolean
  is_firmly_booked: boolean
  show_in_calendar: boolean
  calendar_comment: string | null
  link_url: string | null
  link_label: string | null
  notes: string | null
  created_at?: string
  updated_at?: string
  created_by_name?: string | null
  updated_by_name?: string | null
  created_by_user_id?: string | null
  group_usage_id?: string | null
  unit?: PropertyUnit
  contact?: {
    id: string
    first_name: string | null
    last_name: string | null
    company_name: string | null
    is_company: boolean
  }
  responsible_contact_id?: string | null
  responsible_contact?: {
    id: string
    first_name: string | null
    last_name: string | null
  } | null
  group_usage?: {
    id: string
    name: string | null
    notes: string | null
  } | null
}

export function usePropertyAreas() {
  return useQuery({
    queryKey: ['property_areas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('property_areas')
        .select('*')
        .eq('is_active', true)
        .order('sort_order')
      if (error) throw error
      return data as PropertyArea[]
    }
  })
}

export function usePropertyArea(id: string) {
  return useQuery({
    queryKey: ['property_area', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('property_areas')
        .select('*')
        .eq('id', id)
        .single()
      if (error) throw error
      return data as PropertyArea
    },
    enabled: !!id
  })
}

export function useSavePropertyArea() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (area: Partial<PropertyArea> & { id?: string }) => {
      if (area.id) {
        const { error } = await supabase
          .from('property_areas').update(area).eq('id', area.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('property_areas').insert(area)
        if (error) throw error
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['property_areas'] })
  })
}

export function useDeletePropertyArea() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('property_areas').update({ is_active: false }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['property_areas'] })
  })
}

export function usePropertyUnits(areaId?: string) {
  return useQuery({
    queryKey: ['property_units', areaId],
    queryFn: async () => {
      let query = supabase
        .from('property_units')
        .select('*, area:property_areas(*)')
        .eq('is_active', true)
        .order('nr', { ascending: true })
      if (areaId) query = query.eq('area_id', areaId)
      const { data, error } = await query
      if (error) throw error
      return (data as unknown) as PropertyUnit[]
    }
  })
}

export function usePropertyUnit(id: string) {
  return useQuery({
    queryKey: ['property_unit', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('property_units')
        .select('*, area:property_areas(*)')
        .eq('id', id)
        .single()
      if (error) throw error
      return (data as unknown) as PropertyUnit
    },
    enabled: !!id
  })
}

export function useSavePropertyUnit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (unit: Partial<PropertyUnit> & { id?: string }) => {
      const { area, ...data } = unit as any
      const userName = await getCurrentUserName()
      if (data.id) {
        const { error } = await supabase
          .from('property_units').update({ ...data, updated_by_name: userName, updated_at: new Date().toISOString() }).eq('id', data.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('property_units').insert({ ...data, created_by_name: userName, updated_by_name: userName })
        if (error) throw error
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['property_units'] })
  })
}

export function useDeletePropertyUnit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('property_units').update({ is_active: false }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['property_units'] })
  })
}

export function usePropertyUsages(unitId?: string) {
  return useQuery({
    queryKey: ['property_usages', unitId],
    queryFn: async () => {
      let query = supabase
        .from('property_usages')
        .select(`
          *,
          unit:property_units(id, name, short_code, location, color),
          contact:contacts!contact_id(id, first_name, last_name, company_name, is_company),
          responsible_contact:contacts!responsible_contact_id(id, first_name, last_name),
          group_usage:group_usages(id, name, notes)
        `)
        .eq('is_active', true)
        .order('date_from', { ascending: false })
      if (unitId) query = query.eq('unit_id', unitId)
      const { data, error } = await query
      if (error) throw error
      return (data as unknown) as PropertyUsage[]
    }
  })
}

export function usePropertyUsagesByContact(contactId?: string) {
  return useQuery({
    queryKey: ['property_usages_by_contact', contactId],
    enabled: !!contactId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('property_usages')
        .select(`
          *,
          unit:property_units(id, name, short_code, color)
        `)
        .eq('contact_id', contactId!)
        .order('date_from', { ascending: false })
      if (error) throw error
      return (data as unknown) as PropertyUsage[]
    }
  })
}

export function useGroupUsagesByContact(contactId?: string) {
  return useQuery({
    queryKey: ['group_usages_by_contact', contactId],
    enabled: !!contactId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('group_usages')
        .select('id, name, date_from, date_to, is_active')
        .eq('contact_id', contactId!)
        .order('date_from', { ascending: false })
      if (error) throw error
      return data as Pick<GroupUsage, 'id' | 'name' | 'date_from' | 'date_to' | 'is_active'>[]
    }
  })
}

export function usePropertyUsage(id: string) {
  return useQuery({
    queryKey: ['property_usage', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('property_usages')
        .select(`
          *,
          unit:property_units(id, name, short_code, location, color, article_id, area:property_areas(id, name)),
          contact:contacts!contact_id(id, first_name, last_name, company_name, is_company),
          responsible_contact:contacts!responsible_contact_id(id, first_name, last_name)
        `)
        .eq('id', id)
        .single()
      if (error) throw error
      return (data as unknown) as PropertyUsage
    },
    enabled: !!id
  })
}

export function useSavePropertyUsage() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (usage: Partial<PropertyUsage> & { id?: string }) => {
      const { unit, contact, responsible_contact, ...data } = usage as any
      const userName = await getCurrentUserName()
      if (data.id) {
        const { error } = await supabase
          .from('property_usages').update({ ...data, updated_by_name: userName, updated_at: new Date().toISOString() }).eq('id', data.id)
        if (error) throw error
        return data.id as string
      } else {
        const { data: { user } } = await supabase.auth.getUser()
        // ID clientseitig erzeugen, damit sie ohne SELECT nach dem INSERT bekannt ist
        const newId = crypto.randomUUID()
        const { error } = await supabase.from('property_usages').insert({
          ...data,
          id: newId,
          created_by_name: userName,
          updated_by_name: userName,
          created_by_user_id: user?.id ?? null,
        })
        if (error) throw error
        return newId
      }
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['property_usages'] })
      // Einzelnutzungen stecken auch in den Gastro-Events → dort ebenfalls neu laden
      queryClient.invalidateQueries({ queryKey: ['group_usage'] })
      queryClient.invalidateQueries({ queryKey: ['group_usages'] })
      if (variables.id) {
        queryClient.invalidateQueries({ queryKey: ['property_usage', variables.id] })
      }
    }
  })
}

export function useDeletePropertyUsage() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('property_usages').update({ is_active: false }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['property_usages'] })
  })
}

// ─── Gruppennutzungen ────────────────────────────────────────────────────────

export type GroupUsage = {
  id: string
  name: string
  contact_id: string | null
  responsible_contact_id?: string | null
  date_from: string | null
  date_to: string | null
  handover_date?: string | null
  handover_time?: string | null
  handover_notes?: string | null
  handover_by_contact_id?: string | null
  return_date?: string | null
  return_time?: string | null
  return_notes?: string | null
  return_by_contact_id?: string | null
  notes: string | null
  sharepoint_url: string | null
  storage_path: string | null
  is_active: boolean
  is_firmly_booked: boolean
  created_at: string
  updated_at?: string
  created_by_name?: string | null
  updated_by_name?: string | null
  contact?: {
    id: string
    first_name: string | null
    last_name: string | null
    company_name: string | null
    is_company: boolean
  }
  responsible_contact?: {
    id: string
    first_name: string | null
    last_name: string | null
  } | null
  usages?: PropertyUsage[]
}

export function useGroupUsages() {
  return useQuery({
    queryKey: ['group_usages'],
    queryFn: async () => {
      // Versuche zuerst mit beiden FK-Joins (Spaltenname als Hint, robuster als Constraint-Name)
      const { data, error } = await supabase
        .from('group_usages')
        .select(`
          *,
          contact:contacts!contact_id(id, first_name, last_name, company_name, is_company),
          responsible_contact:contacts!responsible_contact_id(id, first_name, last_name),
          usages:property_usages(
            *,
            unit:property_units(id, name, short_code, max_persons, color)
          )
        `)
        .eq('is_active', true)
        .order('date_from', { ascending: false })

      if (!error) {
        return (data ?? []).map((g: any) => ({
          ...g,
          usages: (g.usages ?? []).filter((u: any) => u.is_active !== false),
        })) as unknown as GroupUsage[]
      }

      // Fallback 1: ohne responsible_contact, aber mit contact_id-Hint
      const { data: d2, error: e2 } = await supabase
        .from('group_usages')
        .select(`
          *,
          contact:contacts!contact_id(id, first_name, last_name, company_name, is_company),
          usages:property_usages(
            *,
            unit:property_units(id, name, short_code, max_persons, color)
          )
        `)
        .eq('is_active', true)
        .order('date_from', { ascending: false })

      if (!e2) {
        return (d2 ?? []).map((g: any) => ({
          ...g,
          responsible_contact: null,
          usages: (g.usages ?? []).filter((u: any) => u.is_active !== false),
        })) as unknown as GroupUsage[]
      }

      // Fallback 2: mit contact_id-Hint, ohne responsible_contact
      const { data: d3, error: e3 } = await supabase
        .from('group_usages')
        .select(`
          *,
          contact:contacts!contact_id(id, first_name, last_name, company_name, is_company),
          usages:property_usages(
            *,
            unit:property_units(id, name, short_code, max_persons, color)
          )
        `)
        .eq('is_active', true)
        .order('date_from', { ascending: false })

      if (e3) throw e3
      return (d3 ?? []).map((g: any) => ({
        ...g,
        responsible_contact: null,
        usages: (g.usages ?? []).filter((u: any) => u.is_active !== false),
      })) as unknown as GroupUsage[]
    }
  })
}

export function useGroupUsage(id: string) {
  return useQuery({
    queryKey: ['group_usage', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('group_usages')
        .select(`
          *,
          contact:contacts!group_usages_contact_id_fkey(id, first_name, last_name, company_name, is_company),
          responsible_contact:contacts!group_usages_responsible_contact_id_fkey(id, first_name, last_name),
          usages:property_usages(
            *,
            unit:property_units(id, name, short_code, location, max_persons, color, article_id, area:property_areas(id, name))
          )
        `)
        .eq('id', id)
        .single()
      if (error) throw error
      // Nur aktive Einzelnutzungen berücksichtigen
      return {
        ...data,
        usages: ((data as any).usages ?? []).filter((u: any) => u.is_active !== false),
      } as unknown as GroupUsage
    },
    enabled: !!id
  })
}

export function useSaveGroupUsage() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (group: Partial<GroupUsage> & { id?: string }) => {
      const { contact, usages, ...data } = group as any
      const userName = await getCurrentUserName()
      if (data.id) {
        const { error } = await supabase
          .from('group_usages').update({ ...data, updated_by_name: userName, updated_at: new Date().toISOString() }).eq('id', data.id)
        if (error) throw error
        return data.id as string
      } else {
        const { data: inserted, error } = await supabase
          .from('group_usages').insert({ ...data, created_by_name: userName, updated_by_name: userName }).select('id').single()
        if (error) throw error
        return inserted.id as string
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group_usages'] })
      queryClient.invalidateQueries({ queryKey: ['group_usage'] })
    }
  })
}

export function useDeleteGroupUsage() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      // Zuerst alle zugehörigen Einzelnutzungen deaktivieren
      const { error: usagesError } = await supabase
        .from('property_usages')
        .update({ is_active: false })
        .eq('group_usage_id', id)
      if (usagesError) throw usagesError

      // Dann das Gastro-Event selbst deaktivieren
      const { error } = await supabase
        .from('group_usages').update({ is_active: false }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group_usages'] })
      queryClient.invalidateQueries({ queryKey: ['property_usages'] })
    }
  })
}

// ─── Datenbereinigung ────────────────────────────────────────────────────────

/**
 * Findet aktive property_usages, deren group_usage bereits deaktiviert wurde.
 * Diese entstehen wenn ein Gastro-Event vor dem Fix vom 2024 gelöscht wurde
 * ohne die verknüpften Nutzungen zu deaktivieren.
 */
export function useOrphanedUsages() {
  return useQuery({
    queryKey: ['orphaned_usages'],
    queryFn: async () => {
      // Schritt 1: Alle IDs aktiver group_usages laden
      const { data: activeGroups, error: groupError } = await supabase
        .from('group_usages')
        .select('id')
        .eq('is_active', true)
      if (groupError) throw groupError
      const activeGroupIds = (activeGroups ?? []).map((g: any) => g.id)

      // Schritt 2: Aktive property_usages mit group_usage_id, die NICHT in der aktiven Liste sind
      const { data: usages, error } = await supabase
        .from('property_usages')
        .select(`
          id, unit_id, date_from, date_to, group_usage_id,
          unit:property_units(id, name, short_code)
        `)
        .eq('is_active', true)
        .not('group_usage_id', 'is', null)
      if (error) throw error

      // Nur die behalten, deren group_usage_id nicht mehr aktiv ist
      const orphaned = ((usages ?? []) as any[]).filter(
        u => !activeGroupIds.includes(u.group_usage_id)
      )

      // Schritt 3: Namen der gelöschten group_usages nachladen (auch inaktive)
      const orphanedGroupIds = [...new Set(orphaned.map((u: any) => u.group_usage_id))]
      let groupNames: Record<string, string> = {}
      if (orphanedGroupIds.length > 0) {
        const { data: inactiveGroups } = await supabase
          .from('group_usages')
          .select('id, name')
          .in('id', orphanedGroupIds)
        ;(inactiveGroups ?? []).forEach((g: any) => { groupNames[g.id] = g.name })
      }

      return orphaned.map((u: any) => ({
        ...u,
        group_usage_name: groupNames[u.group_usage_id] ?? u.group_usage_id,
      }))
    }
  })
}

export function useCleanupOrphanedUsages() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return
      const { error } = await supabase
        .from('property_usages')
        .update({ is_active: false })
        .in('id', ids)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['property_usages'] })
      queryClient.invalidateQueries({ queryKey: ['orphaned_usages'] })
      queryClient.invalidateQueries({ queryKey: ['available_units'] })
    }
  })
}

// ─── Letztes Angebot je Nutzung ─────────────────────────────────────────────

/**
 * Lädt alle Angebot-Dokumente und gibt Maps zurück:
 *   usageAngebotMap:  usageId → neuestes Angebot-Datum
 *   groupAngebotMap:  groupUsageId → neuestes Angebot-Datum
 */
export function useLastAngebotDates() {
  return useQuery({
    queryKey: ['last_angebot_dates'],
    queryFn: async () => {
      // Schritt 1: Angebot-Typen laden
      const { data: types, error: typeError } = await supabase
        .from('document_types')
        .select('id')
        .ilike('name', '%angebot%')
      if (typeError) throw typeError
      const typeIds = (types ?? []).map((t: any) => t.id)
      if (typeIds.length === 0) return { usageAngebotMap: {}, groupAngebotMap: {} }

      // Schritt 2: Alle aktiven Angebot-Dokumente laden
      // Gleiche is_active-Filterung wie useDocumentsByGroupUsage / useDocumentsByUsage
      const { data: docs, error } = await supabase
        .from('documents')
        .select('usage_id, group_usage_id, date')
        .in('document_type_id', typeIds)
        .or('is_active.is.null,is_active.eq.true')
      if (error) throw error

      // Maps aufbauen: je ID das neueste Datum behalten
      const usageAngebotMap: Record<string, string> = {}
      const groupAngebotMap: Record<string, string> = {}
      for (const doc of docs ?? []) {
        if (doc.usage_id) {
          if (!usageAngebotMap[doc.usage_id] || doc.date > usageAngebotMap[doc.usage_id]) {
            usageAngebotMap[doc.usage_id] = doc.date
          }
        }
        if (doc.group_usage_id) {
          if (!groupAngebotMap[doc.group_usage_id] || doc.date > groupAngebotMap[doc.group_usage_id]) {
            groupAngebotMap[doc.group_usage_id] = doc.date
          }
        }
      }
      return { usageAngebotMap, groupAngebotMap }
    },
    staleTime: 0,
  })
}

// Verfügbare Einheiten für einen Zeitraum (für Gruppennutzung)
export function useAvailableUnits(dateFrom: string | null, dateTo: string | null, excludeGroupId?: string) {
  return useQuery({
    queryKey: ['available_units', dateFrom, dateTo, excludeGroupId],
    queryFn: async () => {
      // Alle aktiven, mietbaren Einheiten laden
      const { data: units, error: unitError } = await supabase
        .from('property_units')
        .select('id, nr, name, short_code, color, max_persons, max_extra_beds, max_users, article_id, area:property_areas(id, name, color)')
        .eq('is_active', true)
        .eq('is_rentable', true)
        .order('nr')
      if (unitError) throw unitError

      // Belegte Einheiten im Zeitraum ermitteln
      let usageQuery = supabase
        .from('property_usages')
        .select('unit_id')
        .eq('is_active', true)
        .not('unit_id', 'is', null)
        // Buchung beginnt vor unserem Ende …
        .lte('date_from', dateTo)
        // … UND endet nach unserem Beginn — oder ist dauerhaft (date_to = NULL = unbegrenzt)
        .or(`date_to.is.null,date_to.gte.${dateFrom}`)
      if (excludeGroupId) {
        // NULL-Werte (eigenständige Buchungen) MÜSSEN als belegt zählen → OR-Bedingung notwendig
        usageQuery = usageQuery.or(`group_usage_id.is.null,group_usage_id.neq.${excludeGroupId}`)
      }
      const { data: occupied, error: occError } = await usageQuery
      if (occError) throw occError

      const occupiedIds = new Set((occupied ?? []).map((u: any) => u.unit_id))
      return (units ?? []).map((u: any) => ({
        ...u,
        is_available: !occupiedIds.has(u.id)
      }))
    },
    enabled: !!dateFrom && !!dateTo
  })
}
