import { useState, useEffect, useRef, useMemo } from 'react'
import UsageChat from '@/components/UsageChat'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import {
  useGroupUsage, useSaveGroupUsage, useSavePropertyUsage, useDeletePropertyUsage,
  useDeleteGroupUsage, useAvailableUnits, usePropertyUnits,
} from '@/modules/properties/hooks/useProperties'
import { useContacts, useEmployeeContacts } from '@/hooks/useContacts'
import { useIsAdmin, useIsSuperAdmin, useCanWrite } from '@/hooks/usePermissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import HandoverReturnCards from '@/components/HandoverReturnCards'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  ArrowLeft, Save, CalendarDays, Building2,
  Link, FolderOpen, Check, X, Bed, Users, Trash2, Loader2, UserPlus, FolderPlus, ExternalLink, Receipt, Search, FileText, Pencil, UserCog, Minus,
} from 'lucide-react'
import { useDocumentDraft } from '@/modules/documents/hooks/useDocumentDrafts'
import { useDocumentsByGroupUsage } from '@/modules/documents/hooks/useDocuments'
import { useAppSettings } from '@/hooks/useAppSettings'
import { supabase } from '@/lib/supabase'
import DateRangePicker from '@/components/DateRangePicker'
import AngebotValidityGauge from '@/components/AngebotValidityGauge'

type UnitPersons = { adults: number; children: number; extraBeds: number }

export default function GroupUsageForm() {
  const navigate = useNavigate()
  const location = useLocation()
  const { id } = useParams<{ id?: string }>()
  const isEdit = !!id && id !== 'new'

  // Wiederherstellung nach Kontakt anlegen
  const restoredForm: any = location.state?.savedForm
  const restoredUnitPersons: [string, { adults: number; children: number; extraBeds: number }][] | undefined = location.state?.savedUnitPersons
  const newContactId: string | undefined = location.state?.newContactId

  const { data: existing } = useGroupUsage(id ?? '')
  const { data: allUnits = [] } = usePropertyUnits()
  const { data: beleginhaltDraft } = useDocumentDraft('group', id)
  const { data: linkedDocs = [] } = useDocumentsByGroupUsage(id ?? null)

  // Letztes Angebot-Datum aus verknüpften Belegen ableiten
  const lastAngebotDate = linkedDocs
    .filter(d => d.document_type?.name?.toLowerCase().includes('angebot'))
    .map(d => d.date)
    .sort((a, b) => b.localeCompare(a))[0] ?? null
  const { data: contactResult } = useContacts('', 0, 200)
  const contacts = contactResult?.data ?? []
  const { data: employees = [] } = useEmployeeContacts()
  const saveGroup = useSaveGroupUsage()
  const saveUsage = useSavePropertyUsage()
  const deleteUsage = useDeletePropertyUsage()
  const deleteGroup = useDeleteGroupUsage()
  const isAdmin = useIsAdmin()
  const { data: isSuperAdmin } = useIsSuperAdmin()
  const canWrite = useCanWrite()
  const isReadOnly = !canWrite && !isSuperAdmin

  const { data: appSettings } = useAppSettings(['default_documents_folder'])
  const baseFolder = appSettings?.default_documents_folder ?? ''

  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [folderError, setFolderError] = useState<string | null>(null)
  const [contactSearch, setContactSearch] = useState('')
  const [unitSearch, setUnitSearch] = useState('')

  const handleDelete = async () => {
    if (!id) return
    try {
      setDeleting(true)
      await deleteGroup.mutateAsync(id)
      navigate('/properties/usages')
    } catch (err: any) {
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  const [form, setForm] = useState(() => restoredForm
    ? { ...restoredForm, contact_id: newContactId ?? restoredForm.contact_id }
    : {
        name: '',
        contact_id: '',
        responsible_contact_id: '',
        date_from: '',
        date_to: '',
        handover_date: '',
        handover_time: '',
        handover_by_contact_id: '',
        handover_notes: '',
        return_date: '',
        return_time: '',
        return_by_contact_id: '',
        return_notes: '',
        notes: '',
        sharepoint_url: '',
        is_firmly_booked: false,
      }
  )
  // Kalender-Picker aufgeklappt? Startet offen; klappt sich nach Auswahl zusammen
  const [showDatePicker, setShowDatePicker] = useState(true)
  const [justSaved, setJustSaved] = useState(false)

  // Ausgewählte Einheiten: Map unitId → { adults, children, extraBeds }
  const [unitPersons, setUnitPersons] = useState<Map<string, UnitPersons>>(() =>
    restoredUnitPersons ? new Map(restoredUnitPersons) : new Map()
  )
  const [saving, setSaving] = useState(false)

  // Höhen-Synchronisierung: rechte Karte exakt so hoch wie linke Spalte
  const leftColRef = useRef<HTMLDivElement>(null)
  const [leftHeight, setLeftHeight] = useState<number | null>(null)

  const { data: availableUnits } = useAvailableUnits(
    form.date_from || null,
    form.date_to || null,
    isEdit ? id : undefined
  )

  // Verhindert, dass Hintergrund-Refetches (z.B. nach Window-Focus) das Formular zurücksetzen
  // und damit den "fest gebucht"-Toggle außer Kraft setzen
  const formInitialized = useRef(false)
  // Stand nach dem Laden – dient der Erkennung ungespeicherter Änderungen
  const loadedSnapshot = useRef<string | null>(null)

  useEffect(() => {
    // Nicht überschreiben wenn Formular gerade von Kontakt-Anlegen wiederhergestellt wird
    if (restoredForm) return
    // Nur beim ersten Laden initialisieren – spätere Refetches sollen den Formularstand nicht überschreiben
    if (existing && !formInitialized.current) {
      formInitialized.current = true
      setForm({
        name: existing.name ?? '',
        contact_id: existing.contact_id ?? '',
        responsible_contact_id: (existing as any).responsible_contact_id ?? '',
        date_from: existing.date_from ?? '',
        date_to: existing.date_to ?? '',
        handover_date: (existing as any).handover_date ?? '',
        handover_time: (existing as any).handover_time ?? '',
        handover_by_contact_id: (existing as any).handover_by_contact_id ?? '',
        handover_notes: (existing as any).handover_notes ?? '',
        return_date: (existing as any).return_date ?? '',
        return_time: (existing as any).return_time ?? '',
        return_by_contact_id: (existing as any).return_by_contact_id ?? '',
        return_notes: (existing as any).return_notes ?? '',
        notes: existing.notes ?? '',
        sharepoint_url: existing.sharepoint_url ?? '',
        is_firmly_booked: existing.is_firmly_booked ?? false,
      })
      // Kalender einklappen wenn Zeitraum bereits gesetzt
      if (existing.date_from && existing.date_to) setShowDatePicker(false)
      const map = new Map<string, UnitPersons>()
      for (const u of existing.usages ?? []) {
        if (u.unit_id) {
          map.set(u.unit_id, {
            adults: u.adults_count ?? 0,
            children: u.children_count ?? 0,
            extraBeds: (u as any).extra_beds_count ?? 0,
          })
        }
      }
      setUnitPersons(map)
      loadedSnapshot.current = JSON.stringify({
        form: {
          name: existing.name ?? '',
          contact_id: existing.contact_id ?? '',
          responsible_contact_id: (existing as any).responsible_contact_id ?? '',
          date_from: existing.date_from ?? '',
          date_to: existing.date_to ?? '',
          handover_date: (existing as any).handover_date ?? '',
          handover_time: (existing as any).handover_time ?? '',
          handover_by_contact_id: (existing as any).handover_by_contact_id ?? '',
          handover_notes: (existing as any).handover_notes ?? '',
          return_date: (existing as any).return_date ?? '',
          return_time: (existing as any).return_time ?? '',
          return_by_contact_id: (existing as any).return_by_contact_id ?? '',
          return_notes: (existing as any).return_notes ?? '',
          notes: existing.notes ?? '',
          sharepoint_url: existing.sharepoint_url ?? '',
          is_firmly_booked: existing.is_firmly_booked ?? false,
        },
        persons: [...map],
      })
    }
  }, [existing])

  // ResizeObserver: synchronisiert die Höhe der rechten Karte mit der linken Spalte
  useEffect(() => {
    const el = leftColRef.current
    if (!el) return
    const update = () => setLeftHeight(el.getBoundingClientRect().height)
    const obs = new ResizeObserver(update)
    obs.observe(el)
    update()
    return () => obs.disconnect()
  }, [])

  // Einheit auswählen: Standardwert adults = max_persons (oder max_users bei Räumen ohne Betten)
  const toggleUnit = (unit: any) => {
    setUnitPersons(prev => {
      const next = new Map(prev)
      if (next.has(unit.id)) {
        next.delete(unit.id)
      } else {
        const hasBeds = (unit.max_persons ?? 0) > 0
        next.set(unit.id, {
          // Betten-Einheit: mit max_persons vorbelegen; Raumeinheit: mit 1 starten (nicht mit max_users)
          adults: hasBeds ? (unit.max_persons ?? 0) : 1,
          children: 0,
          extraBeds: 0,
        })
      }
      return next
    })
  }

  // Alle im Event-Zeitraum freien Einheiten mit mindestens einem Bett zuordnen
  // (Vorbelegung wie beim Einzelklick: Personen = Bettenzahl)
  const assignableUnits = ((availableUnits ?? []) as any[]).filter(
    u => u.is_available && (u.max_persons ?? 0) > 0 && !unitPersons.has(u.id)
  )
  const assignAllAvailable = () => {
    setUnitPersons(prev => {
      const next = new Map(prev)
      for (const u of assignableUnits) {
        if (next.has(u.id)) continue
        next.set(u.id, { adults: u.max_persons ?? 0, children: 0, extraBeds: 0 })
      }
      return next
    })
  }

  // Bereits gespeicherte Einzelnutzung einer Einheit dieses Events (falls vorhanden)
  const usageForUnit = (unitId: string) =>
    (existing?.usages ?? []).find((u: any) => u.unit_id === unitId && u.is_active !== false)

  // Klick auf eine bereits gewählte Einheit: Einzelnutzung öffnen (Entkoppeln geht nur über "−")
  const openUsage = (unit: any) => {
    const usage = usageForUnit(unit.id)
    if (!usage || !id) return // noch nicht gespeichert → es gibt noch keine Einzelnutzung
    const dirty = loadedSnapshot.current === null
      || JSON.stringify({ form, persons: [...unitPersons] }) !== loadedSnapshot.current
    if (dirty && !window.confirm('Es gibt ungespeicherte Änderungen am Gastro-Event. Sie gehen verloren, wenn Sie jetzt zur Einzelnutzung wechseln. Trotzdem wechseln?')) return
    navigate(`/properties/usages/${usage.id}/edit`, {
      state: { returnTo: `/properties/group-usages/${id}/edit` },
    })
  }

  // Personenzahl setzen mit Limit-Logik
  const setPersons = (unitId: string, field: 'adults' | 'children' | 'extraBeds', value: number, unit: any) => {
    setUnitPersons(prev => {
      const next = new Map(prev)
      const cur = next.get(unitId)
      if (!cur) return next

      const hasBeds = (unit.max_persons ?? 0) > 0
      // Betten-Einheit: maxTotal = max_extra_beds (oder max_persons); Raumeinheit: max_users
      const maxTotal = hasBeds
        ? (unit.max_extra_beds ?? unit.max_persons ?? 0)
        : (unit.max_users ?? 0)
      const maxExtra = (unit.max_extra_beds ?? 0) - (unit.max_persons ?? 0)

      const updated = { ...cur, [field]: Math.max(0, value) }

      // Aufbettungen dürfen die Differenz (max_extra_beds - max_persons) nicht überschreiten
      updated.extraBeds = Math.min(updated.extraBeds, Math.max(0, maxExtra))

      // Summe aller darf maxTotal nicht überschreiten (nur wenn maxTotal > 0 definiert)
      if (maxTotal > 0) {
        const total = updated.adults + updated.children + updated.extraBeds
        if (total > maxTotal) {
          const overflow = total - maxTotal
          updated[field] = Math.max(0, updated[field] - overflow)
        }
      }

      next.set(unitId, updated)
      return next
    })
  }

  const getContactName = (c: any) => {
    if (!c) return ''
    if (c.is_company) return c.company_name ?? ''
    return [c.first_name, c.last_name].filter(Boolean).join(' ')
  }

  const selectedContact = contacts.find(c => c.id === form.contact_id)

  // Verantwortlicher: Name aus vorgeladenem existing oder aus employees-Liste auflösen
  const responsibleContactId = (form as any).responsible_contact_id as string
  const responsibleName = useMemo(() => {
    if (!responsibleContactId) return ''
    // Versuche zuerst aus dem bereits geladenen existing-Datensatz
    const fromExisting = (existing as any)?.responsible_contact
    if (fromExisting?.id === responsibleContactId) {
      return [fromExisting.first_name, fromExisting.last_name].filter(Boolean).join(' ')
    }
    // Sonst aus der employees-Liste
    const emp = employees.find(e => e.id === responsibleContactId)
    return emp ? [emp.first_name, emp.last_name].filter(Boolean).join(' ') : ''
  }, [responsibleContactId, existing, employees])

  // Kalender-Kurzdarstellung
  const formatDateDE = (s: string) => {
    if (!s) return ''
    const [y, m, d] = s.split('-')
    return `${d}.${m}.${y}`
  }

  const filteredContacts = contacts.filter(c => {
    if (!contactSearch) return false
    const name = getContactName(c)
    return name.toLowerCase().includes(contactSearch.toLowerCase())
  })

  // Einheiten: ausgewählte zuerst, dann nach Suchbegriff gefiltert
  const sortedUnits = (units: any[]) => {
    // Bereits ausgewählte Einheiten sollen immer sichtbar sein – auch wenn sie
    // aus useAvailableUnits gefiltert wurden (z.B. is_rentable=false oder is_active=false).
    // → Fehlende aus allUnits ergänzen.
    const unitIds = new Set(units.map((u: any) => u.id))
    const missingSelected = Array.from(unitPersons.keys())
      .filter(uid => !unitIds.has(uid))
      .map(uid => (allUnits as any[]).find((u: any) => u.id === uid))
      .filter(Boolean)
      .map((u: any) => ({ ...u, is_available: true }))
    const allVisible = [...units, ...missingSelected]

    const selected = allVisible.filter(u => unitPersons.has(u.id))
    const rest = allVisible.filter(u => !unitPersons.has(u.id))
    const search = unitSearch.toLowerCase()
    const filter = (list: any[]) => !search
      ? list
      : list.filter(u =>
          (u.name ?? '').toLowerCase().includes(search) ||
          (u.short_code ?? '').toLowerCase().includes(search) ||
          (u.area?.name ?? '').toLowerCase().includes(search)
        )
    return [...filter(selected), ...filter(rest)]
  }

  const buildGroupFolderName = (): string => {
    const datePart = form.date_from
      ? (form.date_to && form.date_to !== form.date_from
          ? `${form.date_from}_-_${form.date_to}`
          : form.date_from)
      : ''
    return datePart ? `${datePart}_${form.name}` : form.name
  }

  const handleCreateFolder = async () => {
    setCreatingFolder(true)
    setFolderError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const folderName = buildGroupFolderName()
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/graph-service`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({ action: 'createFolder', payload: { path: baseFolder, name: folderName } }),
        }
      )
      const json = await res.json()
      if (!json.success) throw new Error(json.error ?? 'Fehler beim Erstellen des Verzeichnisses')
      if (!json.webUrl) throw new Error('Verzeichnis erstellt, aber keine URL erhalten. Bitte Supabase Edge Function aktualisieren.')
      setForm((f: any) => ({ ...f, sharepoint_url: json.webUrl }))
    } catch (err: any) {
      setFolderError(err.message ?? 'Unbekannter Fehler')
    } finally {
      setCreatingFolder(false)
    }
  }

  const handleSave = async () => {
    if (!form.name || !form.date_from || !form.date_to) return
    setSaving(true)
    try {
      const groupId = await saveGroup.mutateAsync({
        ...(isEdit ? { id } : {}),
        name: form.name,
        contact_id: form.contact_id || null,
        responsible_contact_id: (form as any).responsible_contact_id || null,
        date_from: form.date_from,
        date_to: form.date_to,
        handover_date: (form as any).handover_date || null,
        handover_time: (form as any).handover_time || null,
        handover_by_contact_id: (form as any).handover_by_contact_id || null,
        handover_notes: (form as any).handover_notes || null,
        return_date: (form as any).return_date || null,
        return_time: (form as any).return_time || null,
        return_by_contact_id: (form as any).return_by_contact_id || null,
        return_notes: (form as any).return_notes || null,
        notes: form.notes || null,
        sharepoint_url: form.sharepoint_url || null,
        is_firmly_booked: form.is_firmly_booked ?? false,
      })

      const existingUsages = existing?.usages ?? []
      const selectedUnitIds = new Set(unitPersons.keys())

      // Entfernte Einheiten deaktivieren
      for (const u of existingUsages) {
        if (u.unit_id && !selectedUnitIds.has(u.unit_id)) {
          await deleteUsage.mutateAsync(u.id)
        }
      }

      // Neue Einheiten anlegen / bestehende aktualisieren
      for (const [unitId, persons] of unitPersons) {
        const existingUsage = existingUsages.find(u => u.unit_id === unitId)
        if (existingUsage) {
          await saveUsage.mutateAsync({
            id: existingUsage.id,
            adults_count: persons.adults,
            children_count: persons.children,
            extra_beds_count: persons.extraBeds,
            is_active: true,          // reaktivieren falls vorher deaktiviert
            // Nutzer und Verantwortlichen nur ergänzen, wenn in der Einzelnutzung noch leer
            // (eigene Änderungen in der Einzelnutzung werden nicht überschrieben)
            ...(!existingUsage.contact_id && form.contact_id ? { contact_id: form.contact_id } : {}),
            ...(!(existingUsage as any).responsible_contact_id && (form as any).responsible_contact_id
              ? { responsible_contact_id: (form as any).responsible_contact_id } : {}),
          } as any)
        } else {
          await saveUsage.mutateAsync({
            unit_id: unitId,
            contact_id: form.contact_id || null,
            responsible_contact_id: (form as any).responsible_contact_id || null,
            group_usage_id: groupId,
            date_from: form.date_from,
            date_to: form.date_to,
            is_unlimited: false,
            adults_count: persons.adults,
            children_count: persons.children,
            extra_beds_count: persons.extraBeds,
            is_active: true,
            show_in_calendar: true,
          } as any)
        }
      }

      // Auf der Seite bleiben; neues Event wird direkt im Bearbeiten-Modus weitergeführt
      if (!isEdit && groupId) {
        navigate(`/properties/group-usages/${groupId}/edit`, { replace: true })
      }
      setJustSaved(true)
      setTimeout(() => setJustSaved(false), 3000)
    } finally {
      setSaving(false)
    }
  }

  const dateRangeOk = form.date_from && form.date_to && form.date_from <= form.date_to
  const selectedCount = unitPersons.size

  // Gesamtsummen über alle gewählten Einheiten
  // Für Raumeinheiten (keine Betten) wird adults als "Nutzerzahl" gespeichert → getrennt ausweisen
  const totals = Array.from(unitPersons.entries()).reduce(
    (acc, [uid, p]) => {
      const unit = (allUnits as any[]).find((u: any) => u.id === uid)
      const hasBeds = (unit?.max_persons ?? 0) > 0
      return {
        adults: acc.adults + (hasBeds ? p.adults : 0),
        children: acc.children + (hasBeds ? p.children : 0),
        extraBeds: acc.extraBeds + p.extraBeds,
        users: acc.users + (!hasBeds ? p.adults : 0),
      }
    },
    { adults: 0, children: 0, extraBeds: 0, users: 0 }
  )

  // Stepper-Hilfsfunktion
  const Stepper = ({
    label, value, onMinus, onPlus, max,
  }: { label: string; value: number; onMinus: () => void; onPlus: () => void; max?: number }) => (
    <div className="flex items-center gap-1.5 flex-1">
      <span className="text-xs text-gray-500 w-22 shrink-0">{label}</span>
      <button
        onClick={onMinus}
        className="w-6 h-6 rounded border border-gray-300 text-gray-600 hover:bg-gray-100 text-sm font-bold leading-none flex items-center justify-center"
      >−</button>
      <span className="w-8 text-center text-sm tabular-nums">{value}</span>
      <button
        onClick={onPlus}
        disabled={max !== undefined && value >= max}
        className="w-6 h-6 rounded border border-gray-300 text-gray-600 hover:bg-gray-100 text-sm font-bold leading-none flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed"
      >+</button>
      {max !== undefined && (
        <span className="text-xs text-gray-400">/ {max}</span>
      )}
    </div>
  )

  // Beleginhalt öffnen (Vorbelegung gilt nur, wenn noch kein Entwurf gespeichert ist)
  const openBeleginhalt = () => {
                      const dateFrom = form.date_from ? new Date(form.date_from) : null
                      const dateTo = form.date_to ? new Date(form.date_to) : null
                      const nights = dateFrom && dateTo
                        ? Math.max(1, Math.round((dateTo.getTime() - dateFrom.getTime()) / 86400000))
                        : 1
                      const initialItems = (existing?.usages ?? [])
                        .map(u => {
                          const unit = u.unit as any
                          if (!unit?.article_id) return null
                          const persons_data = unitPersons.get(u.unit_id ?? '')
                          const persons = (persons_data?.adults ?? 0) + (persons_data?.children ?? 0) + (persons_data?.extraBeds ?? 0)
                          const quantity = persons > 0 ? nights * persons : nights
                          return {
                            article_id: unit.article_id as string,
                            unit_name: unit.name ?? undefined,
                            unit_short_code: unit.short_code ?? undefined,
                            unit_area_name: unit.area?.name ?? undefined,
                            unit_location: unit.location ?? undefined,
                            quantity,
                          }
                        })
                        .filter((x): x is NonNullable<typeof x> => x !== null)
                      navigate(`/properties/group-usages/${id}/beleginhalt`, {
                        state: {
                          group_usage_id: id,
                          contact_id: form.contact_id || undefined,
                          service_from: form.date_from || undefined,
                          service_to: form.date_to || undefined,
                          subject_line2: (() => {
                            const name = (form.name ?? '').trim()
                            if (!name) return undefined
                            const de = (iso: string) => {
                              const [y, m, d] = iso.split('-')
                              return `${d}.${m}.${y}`
                            }
                            if (!form.date_from) return name
                            if (!form.date_to || form.date_to === form.date_from) return `${name} am ${de(form.date_from)}`
                            return `${name} vom ${de(form.date_from)} - ${de(form.date_to)}`
                          })(),
                          initial_items: initialItems,
                          returnTo: id && id !== 'new' ? `/properties/group-usages/${id}/edit` : undefined,
                        }
                      })
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate('/properties/usages')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {isEdit ? 'Gastro-Event bearbeiten' : 'Neues Gastro-Event'}
          </h1>
          <p className="text-sm text-gray-500">Mehrere Einheiten für ein Gastro-Event buchen</p>
        </div>
      </div>

      {/* Meta: erstellt/geändert durch */}
      {isEdit && existing && (
        <div className="flex justify-end gap-4 text-xs text-gray-400 mb-2 -mt-2">
          {(existing as any).created_by_name && (
            <span>erstellt von <span className="text-gray-600">{(existing as any).created_by_name}</span></span>
          )}
          {(existing as any).updated_by_name && (
            <span>zuletzt geändert von <span className="text-gray-600">{(existing as any).updated_by_name}</span></span>
          )}
        </div>
      )}

      {/* Interner Chat – ganz oben, vor den Event-Daten */}
      <div className="mb-6">
        <UsageChat groupId={isEdit ? id : undefined} />
      </div>

      {/* Grid: linke Spalte bestimmt Zeilenhöhe; rechte Karte bekommt per ResizeObserver
          dieselbe Pixelhöhe gesetzt und scrollt intern. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:items-start">
        {/* Linke Spalte – ref gemessen für rechte Karte */}
        <div ref={leftColRef} className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Event-Informationen</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {/* Verantwortlicher */}
              <div>
                <Label className="flex items-center gap-1.5">
                  <UserCog className="h-3.5 w-3.5 text-gray-400" />
                  Verantwortlicher
                  <span className="text-xs font-normal text-gray-400 ml-1">(Mitarbeiter)</span>
                </Label>
                {responsibleContactId && responsibleName ? (
                  <div className="mt-1 flex items-center gap-2">
                    <span className="flex-1 text-sm font-medium text-gray-800 bg-indigo-50 border border-indigo-100 rounded-md px-3 py-2">
                      {responsibleName}
                    </span>
                    {!isReadOnly && (
                      <button
                        type="button"
                        title="Verantwortlichen ändern"
                        className="p-2 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                        onClick={() => setForm((f: any) => ({ ...f, responsible_contact_id: '' }))}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ) : !isReadOnly ? (
                  <select
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    value=""
                    onChange={e => setForm((f: any) => ({ ...f, responsible_contact_id: e.target.value }))}
                  >
                    <option value="">— Mitarbeiter auswählen —</option>
                    {employees.map(e => (
                      <option key={e.id} value={e.id}>
                        {[e.first_name, e.last_name].filter(Boolean).join(' ')}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="mt-1 text-sm text-gray-400 italic">Kein Verantwortlicher</p>
                )}
              </div>

              <div>
                <Label>Event-Name *</Label>
                <Input
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="z.B. Hochzeit Müller – Pfingsten 2026"
                  className="mt-1"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label>Kontakt / Hauptbuchender</Label>
                  {!form.contact_id && !isReadOnly && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5 h-7 text-xs"
                      onClick={() => navigate('/contacts/new', {
                        state: {
                          returnTo: id && id !== 'new' ? `/properties/group-usages/${id}/edit` : '/properties/group-usages/new',
                          returnState: {
                            savedForm: form,
                            savedUnitPersons: Array.from(unitPersons.entries()),
                          },
                          defaultContactType: 'Mieter',
                        }
                      })}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Neuer Kontakt
                    </Button>
                  )}
                </div>
                <div className="mt-1 space-y-2">
                  {!form.contact_id && !isReadOnly && (
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                      <Input
                        placeholder="Kontakt suchen…"
                        value={contactSearch}
                        onChange={e => setContactSearch(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                  )}
                  {selectedContact && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => window.open(`/contacts/${form.contact_id}/edit`, '_blank')}
                        className="flex-1 text-left text-sm text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-2 rounded transition-colors"
                      >
                        ✅ {getContactName(selectedContact)}
                      </button>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => setForm((f: any) => ({ ...f, contact_id: '' }))}
                          className="text-gray-400 hover:text-red-500 transition-colors"
                          title="Kontakt entfernen"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  )}
                  {!form.contact_id && contactSearch && (
                    <div className="border rounded-md bg-white shadow-sm max-h-48 overflow-y-auto">
                      {filteredContacts.length === 0 ? (
                        <p className="px-3 py-2 text-sm text-gray-400">Keine Treffer</p>
                      ) : filteredContacts.slice(0, 20).map(c => (
                        <button
                          key={c.id}
                          onClick={() => { setForm((f: any) => ({ ...f, contact_id: c.id })); setContactSearch('') }}
                          className="w-full text-left px-3 py-2 hover:bg-blue-50 text-sm border-b last:border-0"
                        >
                          <span className="font-medium">{getContactName(c)}</span>
                          {(c as any).email_main && (
                            <span className="text-gray-400 ml-2 text-xs">{(c as any).email_main}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <Label>Zeitraum *</Label>
                <div className="mt-1">
                  {!showDatePicker && form.date_from && form.date_to ? (
                    /* Kompakte Anzeige nach Auswahl */
                    <button
                      type="button"
                      onClick={() => setShowDatePicker(true)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-background text-sm hover:bg-gray-50 transition-colors text-left"
                      title="Zeitraum ändern"
                    >
                      <CalendarDays className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span className="flex-1 font-medium text-gray-800">
                        {formatDateDE(form.date_from)} – {formatDateDE(form.date_to)}
                      </span>
                      <Pencil className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                    </button>
                  ) : (
                    <DateRangePicker
                      dateFrom={form.date_from}
                      dateTo={form.date_to}
                      onChange={(from, to) => {
                        setForm((f: any) => ({ ...f, date_from: from, date_to: to }))
                        // Automatisch einklappen sobald beide Daten gesetzt sind
                        if (from && to) setShowDatePicker(false)
                      }}
                    />
                  )}
                </div>
              </div>

              <div>
                <Label>Notizen</Label>
                <textarea
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[80px]"
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Besonderheiten, Wünsche, ..."
                />
              </div>
            </CardContent>
          </Card>

          {/* Beleginhalt */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Receipt className="h-4 w-4 text-blue-500" />
                {id ? (
                  <button
                    type="button"
                    onClick={openBeleginhalt}
                    className="hover:text-blue-700 hover:underline text-left"
                    title="Beleginhalt öffnen"
                  >
                    Beleginhalt →
                  </button>
                ) : (
                  <span>Beleginhalt</span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Angebots-Validität + fest gebucht */}
              <AngebotValidityGauge
                lastAngebotDate={lastAngebotDate}
                isFirmlyBooked={form.is_firmly_booked ?? false}
                onToggleFirmlyBooked={val => {
                  setForm((f: any) => ({ ...f, is_firmly_booked: val }))
                  // Sofort in DB speichern ohne manuelles Klicken auf "Speichern"
                  if (isEdit && id) {
                    saveGroup.mutate({ id, is_firmly_booked: val } as any)
                  }
                }}
                disabled={isReadOnly}
              />
              <p className="text-xs text-gray-500">
                {!id
                  ? 'Erst nach dem Speichern verfügbar.'
                  : beleginhaltDraft
                    ? `Gespeichert ${new Date(beleginhaltDraft.updated_at).toLocaleString('de-DE')}${beleginhaltDraft.updated_by_name ? ` · ${beleginhaltDraft.updated_by_name}` : ''}`
                    : 'Noch kein Beleginhalt gespeichert. Positionen, Betreff und Klauseln für Angebot/Rechnung erfassen.'}
              </p>
            </CardContent>
          </Card>

          {/* Dokumente / SharePoint */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-blue-500" />
                Dokumente &amp; Verträge
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {form.sharepoint_url ? (
                <div className="space-y-2">
                  <a
                    href={form.sharepoint_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-sm text-blue-700 hover:underline bg-blue-50 px-3 py-2 rounded w-full"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" />
                    Ordner öffnen →
                  </a>
                  <div>
                    <Label className="flex items-center gap-1.5 text-xs text-gray-500">
                      <Link className="h-3 w-3" />
                      SharePoint-Link
                    </Label>
                    <Input
                      value={form.sharepoint_url}
                      onChange={e => setForm((f: any) => ({ ...f, sharepoint_url: e.target.value }))}
                      placeholder="https://whpra.sharepoint.com/..."
                      className="mt-1 font-mono text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-2 w-full justify-center"
                    disabled={creatingFolder || !form.name || !baseFolder}
                    onClick={handleCreateFolder}
                  >
                    {creatingFolder
                      ? <><Loader2 className="h-4 w-4 animate-spin" /> Verzeichnis wird erstellt…</>
                      : <><FolderPlus className="h-4 w-4" /> Verzeichnis erstellen</>}
                  </Button>
                  {!baseFolder && (
                    <p className="text-xs text-amber-600">Kein Basisordner konfiguriert (Setup → Verzeichnis Dokumente)</p>
                  )}
                  {!form.name && (
                    <p className="text-xs text-gray-400">Zuerst einen Event-Namen eingeben</p>
                  )}
                  {folderError && (
                    <p className="text-xs text-red-600">{folderError}</p>
                  )}
                  <div>
                    <Label className="flex items-center gap-1.5 text-xs text-gray-500">
                      <Link className="h-3 w-3" />
                      Oder Link manuell eintragen
                    </Label>
                    <Input
                      value={form.sharepoint_url}
                      onChange={e => setForm((f: any) => ({ ...f, sharepoint_url: e.target.value }))}
                      placeholder="https://whpra.sharepoint.com/..."
                      className="mt-1 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              
              {/* Verknüpfte Belege */}
              {linkedDocs.length > 0 && (
                <div className="pt-2 border-t">
                  <p className="text-xs font-medium text-gray-500 mb-2">Verknüpfte Belege</p>
                  <ul className="space-y-1">
                    {linkedDocs.map(doc => (
                      <li key={doc.id}>
                        <a
                          href={`/documents/${doc.id}/edit`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2 text-sm text-blue-700 hover:underline hover:text-blue-900 group"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0 text-blue-400 group-hover:text-blue-600" />
                          <span>
                            {doc.document_type?.name ?? 'Beleg'}
                            {' '}
                            <span className="font-mono">{doc.document_number}</span>
                            {' '}
                            <span className="text-gray-500">
                              vom {new Date(doc.date).toLocaleDateString('de-DE')}
                            </span>
                            {doc.created_by_name && (
                              <span className="text-gray-400 text-xs ml-1">· {doc.created_by_name}</span>
                            )}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Übergabe + Rückgabe */}
          <HandoverReturnCards values={form as any} onChange={(f, v) => setForm((p: any) => ({ ...p, [f]: v }))} />
        </div> {/* end left column */}

        {/* Rechte Spalte: Höhe = linke Spalte via ResizeObserver; innere Liste scrollt */}
        <Card
          className="flex flex-col overflow-hidden"
          style={leftHeight ? { height: `${leftHeight}px` } : undefined}
        >
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-indigo-500" />
                Einheiten für dieses Event
                {selectedCount > 0 && (
                  <Badge className="bg-indigo-500 text-white">{selectedCount} gewählt</Badge>
                )}
              </CardTitle>

              {/* Gesamtsumme aller gewählten Einheiten */}
              {selectedCount > 0 && (
                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-gray-500">
                  {totals.adults > 0 && (
                    <span className="flex items-center gap-1">
                      <Users className="h-3 w-3 text-indigo-400" />
                      <span className="text-indigo-700 font-medium">{totals.adults}</span> Erw.
                    </span>
                  )}
                  {totals.children > 0 && (
                    <span>
                      <span className="text-indigo-700 font-medium">{totals.children}</span> Kinder
                    </span>
                  )}
                  {totals.extraBeds > 0 && (
                    <span className="flex items-center gap-1">
                      <Bed className="h-3 w-3 text-indigo-400" />
                      <span className="text-indigo-700 font-medium">{totals.extraBeds}</span> Aufbettungen
                    </span>
                  )}
                  {totals.users > 0 && (
                    <span className="flex items-center gap-1">
                      <Users className="h-3 w-3 text-indigo-400" />
                      <span className="text-indigo-700 font-medium">{totals.users}</span> Nutzer
                    </span>
                  )}
                  {totals.adults === 0 && totals.children === 0 && totals.extraBeds === 0 && totals.users === 0 && (
                    <span className="text-gray-400">0 Personen</span>
                  )}
                </div>
              )}

              {!dateRangeOk && (
                <p className="text-xs text-amber-600 flex items-center gap-1">
                  <CalendarDays className="h-3 w-3" />
                  Zuerst Von- und Bis-Datum eingeben, um freie Einheiten zu sehen
                </p>
              )}
            </CardHeader>
            <CardContent className="flex flex-col flex-1 min-h-0">
              {dateRangeOk && availableUnits && (
                <div className="flex flex-col flex-1 min-h-0">
                  {/* Einheiten-Suchfilter + Button "alle freien zuordnen" */}
                  <div className="mb-3 shrink-0 flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[10rem]">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                      <Input
                        placeholder="Einheiten filtern…"
                        value={unitSearch}
                        onChange={e => setUnitSearch(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                    {!isReadOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5 whitespace-nowrap"
                        disabled={assignableUnits.length === 0}
                        onClick={assignAllAvailable}
                        title="Ordnet alle im Zeitraum freien Einheiten mit mindestens einem Bett zu"
                      >
                        <Bed className="h-4 w-4" />
                        Alle freien zuordnen ({assignableUnits.length})
                      </Button>
                    )}
                  </div>
                {/* Scrollbereich: auf Desktop flex-1 (table-cell gibt definierte Höhe),
                    auf Mobile max-h als Fallback */}
                <div className="space-y-2 pr-1 overflow-y-auto flex-1 min-h-0 max-h-[400px] lg:max-h-none">
                  {(() => {
                    const list = sortedUnits(availableUnits)
                    const firstUnselectedIdx = list.findIndex(u => !unitPersons.has(u.id))
                    return list.map((unit: any, idx: number) => {
                      const persons = unitPersons.get(unit.id)
                      const selected = !!persons
                      const showDivider = unitPersons.size > 0 && idx === firstUnselectedIdx
                    const available = unit.is_available
                    const maxBeds = unit.max_persons ?? 0
                    const maxExtraBeds = unit.max_extra_beds ?? 0
                    const maxUsers = unit.max_users ?? 0
                    const hasBeds = maxBeds > 0
                    const maxExtra = Math.max(0, maxExtraBeds - maxBeds)
                    // Kapazität: Betten-Einheiten nutzen max_extra_beds/max_persons, sonst max_users
                    const maxTotal = hasBeds ? (maxExtraBeds > 0 ? maxExtraBeds : maxBeds) : maxUsers

                      return (
                        <div key={unit.id}>
                        {showDivider && (
                          <div className="flex items-center gap-2 py-1 mb-1">
                            <div className="flex-1 border-t border-gray-200" />
                            <span className="text-xs text-gray-400 shrink-0">Weitere Einheiten</span>
                            <div className="flex-1 border-t border-gray-200" />
                          </div>
                        )}
                      <div
                        className={`
                          rounded-lg border transition-all
                          ${selected
                            ? 'border-indigo-400 bg-indigo-50 ring-1 ring-indigo-400'
                            : available
                              ? 'border-gray-200 hover:border-indigo-300 hover:bg-gray-50'
                              : 'border-gray-100 bg-gray-50 opacity-50'
                          }
                        `}
                      >
                        {/* Klickbereich: Kopfzeile */}
                        <div
                          role="button"
                          tabIndex={0}
                          title={selected ? 'Klicken: Einzelnutzung öffnen' : undefined}
                          onClick={() => {
                            if (selected) openUsage(unit)
                            else if (available) toggleUnit(unit)
                          }}
                          onKeyDown={e => {
                            if (e.key !== 'Enter' && e.key !== ' ') return
                            e.preventDefault()
                            if (selected) openUsage(unit)
                            else if (available) toggleUnit(unit)
                          }}
                          className={`w-full text-left p-3 ${(!available && !selected) ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div
                                className="w-3 h-3 rounded-full flex-shrink-0"
                                style={{ backgroundColor: unit.color ?? '#94a3b8' }}
                              />
                              <span className="font-medium text-sm">
                                {unit.name ?? unit.short_code ?? '–'}
                              </span>
                              {unit.short_code && unit.name && (
                                <span className="text-xs text-gray-400 font-mono">{unit.short_code}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {unit.max_persons && (
                                <span className="flex items-center gap-1 text-xs text-gray-500" title="Betten / max. Aufbettung">
                                  <Bed className="h-3 w-3" />
                                  {unit.max_persons}
                                  {unit.max_extra_beds > unit.max_persons
                                    ? <span className="text-gray-400">+{unit.max_extra_beds - unit.max_persons}</span>
                                    : null}
                                </span>
                              )}
                              {selected
                                ? (
                                  <>
                                    <Check className="h-4 w-4 text-indigo-500" />
                                    {!isReadOnly && (
                                      <button
                                        type="button"
                                        title="Einheit aus dem Event entfernen"
                                        onClick={e => { e.stopPropagation(); toggleUnit(unit) }}
                                        className="p-1 rounded border border-red-200 text-red-500 hover:bg-red-50 hover:text-red-600"
                                      >
                                        <Minus className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </>
                                )
                                : !available
                                  ? <X className="h-4 w-4 text-red-400" />
                                  : null
                              }
                            </div>
                          </div>
                          {unit.area && (
                            <p className="text-xs text-gray-400 mt-0.5 ml-5">{unit.area.name}</p>
                          )}
                          {!available && !selected && (
                            <p className="text-xs text-red-400 mt-0.5 ml-5">Im Zeitraum belegt</p>
                          )}
                        </div>

                        {/* Personenanzahl — nur wenn ausgewählt */}
                        {selected && persons && (
                          <div
                            className="px-3 pb-3 pt-2 border-t border-indigo-200 space-y-2"
                            onClick={e => e.stopPropagation()}
                          >
                            {/* Hinweis Kapazität */}
                            <p className="text-xs text-gray-400">
                              {hasBeds
                                ? <>
                                    {maxBeds} Betten
                                    {maxExtra > 0 ? ` + ${maxExtra} Aufbettungen möglich` : ''}
                                  </>
                                : maxUsers > 0
                                  ? `Max. ${maxUsers} Personen`
                                  : 'Keine Kapazität definiert'
                              }
                              {maxTotal > 0 && <>{' '}— {hasBeds ? `Summe: ${persons.adults + persons.children + persons.extraBeds}` : `${persons.adults}`} / {maxTotal}</>}
                            </p>

                            {/* Betten-Einheit: Erwachsene + Kinder */}
                            {hasBeds && (
                              <>
                                <Stepper
                                  label="Erwachsene"
                                  value={persons.adults}
                                  onMinus={() => setPersons(unit.id, 'adults', persons.adults - 1, unit)}
                                  onPlus={() => setPersons(unit.id, 'adults', persons.adults + 1, unit)}
                                  max={maxTotal - persons.children - persons.extraBeds}
                                />
                                <Stepper
                                  label="Kinder"
                                  value={persons.children}
                                  onMinus={() => setPersons(unit.id, 'children', persons.children - 1, unit)}
                                  onPlus={() => setPersons(unit.id, 'children', persons.children + 1, unit)}
                                  max={maxTotal - persons.adults - persons.extraBeds}
                                />
                              </>
                            )}
                            {/* Aufbettungen — nur wenn Kapazität darüber hinaus */}
                            {maxExtra > 0 && (
                              <Stepper
                                label="Aufbettungen"
                                value={persons.extraBeds}
                                onMinus={() => setPersons(unit.id, 'extraBeds', persons.extraBeds - 1, unit)}
                                onPlus={() => setPersons(unit.id, 'extraBeds', persons.extraBeds + 1, unit)}
                                max={Math.min(maxExtra, maxTotal - persons.adults - persons.children)}
                              />
                            )}
                            {/* Raumeinheit ohne Betten: Nutzerzahl */}
                            {!hasBeds && maxUsers > 0 && (
                              <Stepper
                                label="Nutzerzahl"
                                value={persons.adults}
                                onMinus={() => setPersons(unit.id, 'adults', persons.adults - 1, unit)}
                                onPlus={() => setPersons(unit.id, 'adults', persons.adults + 1, unit)}
                                max={maxUsers}
                              />
                            )}
                          </div>
                        )}
                      </div>
                      </div>
                      )
                    })
                  })()}
                </div>
                </div>
              )}
              {dateRangeOk && !availableUnits && (
                <div className="text-center text-gray-400 py-8 text-sm">Lade Einheiten...</div>
              )}
            </CardContent>
        </Card>
      </div> {/* end grid */}

      {/* Footer */}
      <div className="flex items-center justify-between mt-6 pt-4 border-t">
        {/* Links: Löschen (nur Admin/Super-Admin beim Bearbeiten) */}
        <div>
          {(isAdmin || isSuperAdmin) && isEdit && (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  className="gap-1"
                  disabled={deleting}
                  onClick={handleDelete}
                >
                  {deleting
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Trash2 className="h-4 w-4" />
                  }
                  Ja, löschen
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Abbrechen
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="gap-2 text-destructive hover:text-destructive hover:bg-red-50"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" />
                Event löschen
              </Button>
            )
          )}
        </div>

        {/* Rechts: Abbrechen + Speichern */}
        <div className="flex items-center gap-3">
          {isReadOnly && (
            <span className="text-sm text-amber-600 flex items-center gap-1.5">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
              Keine Schreibberechtigung
            </span>
          )}
          {justSaved && <span className="text-sm text-green-600">✓ Gespeichert</span>}
          <Button variant="outline" onClick={() => navigate('/properties/usages')}>
            {isReadOnly ? 'Schließen' : 'Zurück zur Übersicht'}
          </Button>
          {!isReadOnly && (
            <Button
              onClick={handleSave}
              disabled={saving || !form.name || !dateRangeOk}
              className="gap-2"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Wird gespeichert...' : `Event speichern (${selectedCount} Einheiten)`}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
