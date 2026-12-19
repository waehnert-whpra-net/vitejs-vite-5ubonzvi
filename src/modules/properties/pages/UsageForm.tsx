import { useState, useEffect } from 'react'
import UsageChat from '@/components/UsageChat'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { usePropertyUsage, usePropertyUnits, usePropertyUsages, useSavePropertyUsage } from '@/modules/properties/hooks/useProperties'
import { useContacts, useEmployeeContacts } from '@/hooks/useContacts'
import { useIsAdmin, useCanWrite, useIsSaunameister, useMyProfile, useMyContact } from '@/hooks/usePermissions'
import { SAUNA_UNIT_NAME } from '@/lib/constants'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ArrowLeft, Save, Search, UserPlus, UserCog, Link2, ExternalLink, Pencil, FolderOpen, FolderPlus, Loader2, Receipt, FileText, X, CalendarDays } from 'lucide-react'
import { useDocumentDraft } from '@/modules/documents/hooks/useDocumentDrafts'
import { useDocumentsByUsage } from '@/modules/documents/hooks/useDocuments'
import { useAppSettings } from '@/hooks/useAppSettings'
import { supabase } from '@/lib/supabase'
import DateRangePicker from '@/components/DateRangePicker'
import HandoverReturnCards from '@/components/HandoverReturnCards'
import AngebotValidityGauge from '@/components/AngebotValidityGauge'

// Nur http(s)-Links zulassen; fehlendes Schema (z. B. "drive.google.com/...") ergänzen
function normalizeUrl(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`
  try {
    const u = new URL(withScheme)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}


const RENTAL_PERIODS = ['pro Woche', 'pro Monat', 'einmalig', 'pro Tag', 'pro Tag und Person']

  export default function UsageForm() {
  const navigate = useNavigate()
  const { id } = useParams()
  const location = useLocation()
  const fromCalendar = location.state?.from === 'calendar'
  // Rücksprungziel (z. B. Gastro-Event-Formular, aus dem die Einzelnutzung geöffnet wurde)
  const returnTo: string | undefined = location.state?.returnTo
  const calendarDate = location.state?.calendarDate
  // Wiederherstellung nach Kontakt anlegen: gespeicherter Formularstand + neue contactId
  const restoredForm: Record<string, any> | undefined = location.state?.savedForm
  const newContactId: string | undefined = location.state?.newContactId
  const isEdit = !!id
  const { data: existing } = usePropertyUsage(id ?? '')
  const { data: unitsResult } = usePropertyUnits()
  const { data: allUsagesResult } = usePropertyUsages()
  const { data: contactsResult } = useContacts('', 0, 1000)
  const saveUsage = useSavePropertyUsage()
  const isAdmin = useIsAdmin()
  const canWrite = useCanWrite()
  const isSaunameister = useIsSaunameister()
  const { data: myProfile } = useMyProfile()
  const { data: myContact } = useMyContact()
  const isReadOnly = !canWrite

  const units = unitsResult ?? []
  const allUsages = allUsagesResult ?? []
  const contacts = contactsResult?.data ?? []

  const { data: employees = [] } = useEmployeeContacts()
  const { data: appSettings } = useAppSettings(['default_documents_folder'])
  const baseFolder = appSettings?.default_documents_folder ?? ''
  const { data: beleginhaltDraft } = useDocumentDraft('usage', id)
  const { data: linkedDocs = [] } = useDocumentsByUsage(id ?? '')

  // Letztes Angebot-Datum aus verknüpften Belegen ableiten
  const lastAngebotDate = linkedDocs
    .filter(d => d.document_type?.name?.toLowerCase().includes('angebot'))
    .map(d => d.date)
    .sort((a, b) => b.localeCompare(a))[0] ?? null

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [contactSearch, setContactSearch] = useState('')
  const [unitSearch, setUnitSearch] = useState('')
  const [onlyAvailableUnits, setOnlyAvailableUnits] = useState(false)
  const [editingLink, setEditingLink] = useState(false)
  // Kalender nach der Auswahl einklappen (wie beim Gastro-Event); Klick auf die Zeile öffnet ihn wieder
  const [showDatePicker, setShowDatePicker] = useState(true)
  const [justSaved, setJustSaved] = useState(false)
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [folderError, setFolderError] = useState<string | null>(null)

  type FormState = {
    unit_id: string
    contact_id: string
    is_unlimited: boolean
    rental_period: string
    date_from: string
    date_to: string
    rent_actual: string
    handover_date: string
    handover_time: string
    handover_notes: string
    handover_by_contact_id: string
    return_date: string
    return_time: string
    return_notes: string
    return_by_contact_id: string
    children_count: string
    adults_count: string
    is_active: boolean
    is_firmly_booked: boolean
    notes: string
    show_in_calendar: boolean
    calendar_comment: string
    link_url: string
    link_label: string
    responsible_contact_id: string
  }

  const emptyForm: FormState = {
    unit_id: '',
    contact_id: '',
    is_unlimited: false,
    rental_period: 'pro Woche',
    date_from: '',
    date_to: '',
    rent_actual: '',
    handover_date: '',
    handover_time: '',
    handover_notes: '',
    handover_by_contact_id: '',
    return_date: '',
    return_time: '',
    return_notes: '',
    return_by_contact_id: '',
    children_count: '0',
    adults_count: '0',
    is_active: true,
    is_firmly_booked: false,
    notes: '',
    show_in_calendar: true,
    calendar_comment: '',
    link_url: '',
    link_label: '',
    responsible_contact_id: '',
  }

  const [form, setForm] = useState<FormState>(() =>
    restoredForm
      ? { ...emptyForm, ...restoredForm, contact_id: newContactId ?? restoredForm.contact_id }
      : emptyForm
  )

  // Ermittelt ob die gewählte Einheit eine Raumeinheit ist (max_users statt Betten)
  const selectedUnit = units.find(u => u.id === form.unit_id)
  const unitHasBeds = (selectedUnit?.max_persons ?? 0) > 0
  const unitHasUsers = !unitHasBeds && (selectedUnit?.max_users ?? 0) > 0
  const unitMaxUsers = selectedUnit?.max_users ?? 0

  // Saunameister: Sauna-Einheit automatisch vorauswählen (neue Nutzung)
  useEffect(() => {
    if (!isSaunameister || isEdit || !units.length) return
    const saunaUnit = units.find(u => u.name === SAUNA_UNIT_NAME)
    if (saunaUnit) setForm(prev => ({ ...prev, unit_id: saunaUnit.id }))
  }, [isSaunameister, isEdit, units])

  // Saunameister: Verantwortlicher ist immer er selbst (neue Nutzung)
  useEffect(() => {
    if (!isSaunameister || isEdit || !myContact) return
    setForm(prev => prev.responsible_contact_id === myContact.id ? prev : { ...prev, responsible_contact_id: myContact.id })
  }, [isSaunameister, isEdit, myContact])

  // Saunameister: Kann nur eigene Nutzungen bearbeiten
  const isSaunaOwnUsage = !isEdit || (existing as any)?.created_by_user_id === myProfile?.id
  const isSaunaReadOnly = isSaunameister && !isSaunaOwnUsage

  useEffect(() => {
    if (!existing) return
    setForm({
      unit_id: existing.unit_id ?? '',
      contact_id: existing.contact_id ?? '',
      is_unlimited: existing.is_unlimited ?? false,
      rental_period: existing.rental_period ?? 'pro Woche',
      date_from: existing.date_from ?? '',
      date_to: existing.date_to ?? '',
      rent_actual: existing.rent_actual?.toString() ?? '',
      handover_date: existing.handover_date ?? '',
      handover_time: existing.handover_time ?? '',
      handover_notes: existing.handover_notes ?? '',
      handover_by_contact_id: (existing as any).handover_by_contact_id ?? '',
      return_date: existing.return_date ?? '',
      return_time: existing.return_time ?? '',
      return_notes: existing.return_notes ?? '',
      return_by_contact_id: (existing as any).return_by_contact_id ?? '',
      children_count: existing.children_count?.toString() ?? '0',
      adults_count: existing.adults_count?.toString() ?? '0',
      is_active: existing.is_active ?? true,
      is_firmly_booked: existing.is_firmly_booked ?? false,
      notes: existing.notes ?? '',
      show_in_calendar: existing.show_in_calendar ?? true,
      calendar_comment: existing.calendar_comment ?? '',
      link_url: existing.link_url ?? '',
      link_label: existing.link_label ?? '',
      responsible_contact_id: (existing as any).responsible_contact_id ?? '',
    })
    if (existing.date_from && existing.date_to) setShowDatePicker(false)
  }, [existing])

  const formatDateDE = (s: string) => {
    if (!s) return ''
    const [y, m, d] = s.split('-')
    return `${d}.${m}.${y}`
  }

  const set = (field: string, value: string | boolean) =>
    setForm(prev => ({ ...prev, [field]: value }))

  const toggle = (field: string) => {
    const newVal = !(form[field as keyof typeof form])
    setForm(prev => ({ ...prev, [field]: newVal }))
    // Auto-Save für boolesche Felder bei bestehenden Nutzungen
    if (isEdit) saveUsage.mutate({ id, [field]: newVal })
  }

  const ToggleButton = ({ field, label }: { field: string; label: string }) => (
    <div className="flex items-center gap-3">
      <button
        onClick={() => toggle(field)}
        className={`
          relative inline-flex h-6 w-11 items-center rounded-full transition-colors
          ${form[field as keyof typeof form] ? 'bg-blue-600' : 'bg-gray-200'}
        `}
      >
        <span className={`
          inline-block h-4 w-4 transform rounded-full bg-white transition-transform
          ${form[field as keyof typeof form] ? 'translate-x-6' : 'translate-x-1'}
        `} />
      </button>
      <Label>{label}</Label>
    </div>
  )

  const filteredContacts = contacts.filter(c => {
    const name = c.is_company
      ? c.company_name ?? ''
      : [c.first_name, c.last_name].filter(Boolean).join(' ')
    return name.toLowerCase().includes(contactSearch.toLowerCase())
  })

  // Ermittelt, ob eine Einheit aktuell (heute) anderweitig vermietet/genutzt ist
  const isUnitCurrentlyOccupied = (unitId: string): boolean => {
    const now = new Date()
    return allUsages.some(u => {
      if (u.unit_id !== unitId) return false
      // bei Bearbeitung die eigene Nutzung nicht mitzählen
      if (isEdit && u.id === id) return false

      const from = u.date_from ? new Date(u.date_from) : null
      const to = u.date_to ? new Date(u.date_to) : null

      if (from && from > now) return false // zukünftig -> blockiert "jetzt" nicht
      if (!u.is_unlimited && to && to < now) return false // bereits beendet

      return true // läuft gerade (unbefristet oder im Zeitraum)
    })
  }

  const filteredUnits = units.filter(u => {
    const matchesSearch =
      u.name?.toLowerCase().includes(unitSearch.toLowerCase()) ||
      u.short_code?.toLowerCase().includes(unitSearch.toLowerCase()) ||
      u.location?.toLowerCase().includes(unitSearch.toLowerCase())

    if (!matchesSearch) return false

    if (onlyAvailableUnits && isUnitCurrentlyOccupied(u.id)) return false

    return true
  })

  const getContactName = (id: string) => {
    const c = contacts.find(c => c.id === id)
    if (!c) return ''
    return c.is_company
      ? c.company_name ?? ''
      : [c.first_name, c.last_name].filter(Boolean).join(' ')
  }

  const getUnitName = (id: string) => {
    const u = units.find(u => u.id === id)
    if (!u) return ''
    return `${u.short_code ? `[${u.short_code}] ` : ''}${u.name ?? u.location ?? ''}`
  }

  // Berechnet die Gesamtmiete basierend auf Zeitraum, Datum und Personen
  const calcRent = (): string => {
    const rate = parseFloat(form.rent_actual)
    if (!form.rent_actual || isNaN(rate)) return ''

    const adults = parseInt(form.adults_count) || 0
    const children = parseInt(form.children_count) || 0
    const weightedPersons = adults + children * 0.5

    const from = form.date_from ? new Date(form.date_from) : null
    const to = form.is_unlimited ? null : (form.date_to ? new Date(form.date_to) : null)

    const days = (from && to)
      ? Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000) + 1)
      : null

    switch (form.rental_period) {
      case 'pro Tag und Person':
        if (days == null) return ''
        return (rate * weightedPersons * days).toFixed(2)
      case 'pro Tag':
        if (days == null) return ''
        return (rate * days).toFixed(2)
      case 'pro Woche':
        if (days == null) return rate.toFixed(2)
        return (rate * (days / 7)).toFixed(2)
      case 'pro Monat':
        if (days == null) return rate.toFixed(2)
        return (rate * (days / 30.44)).toFixed(2)
      case 'einmalig':
        return rate.toFixed(2)
      default:
        return ''
    }
  }

  const buildFolderName = (): string => {
    const unitName = getUnitName(form.unit_id).replace(/^\[.*?\]\s*/, '').trim()
    const datePart = form.date_from
      ? (form.date_to && form.date_to !== form.date_from
          ? `${form.date_from}_-_${form.date_to}`
          : form.date_from)
      : ''
    return datePart ? `${datePart}_${unitName}` : unitName
  }

  const handleCreateFolder = async () => {
    setCreatingFolder(true)
    setFolderError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const folderName = buildFolderName()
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
      setForm(f => ({ ...f, link_url: json.webUrl, link_label: folderName }))
    } catch (err: any) {
      setFolderError(err.message ?? 'Unbekannter Fehler')
    } finally {
      setCreatingFolder(false)
    }
  }

  const handleSave = async () => {
    if (form.link_url.trim() && !normalizeUrl(form.link_url)) {
      setError('Der Link ist ungültig. Bitte eine Adresse wie https://drive.google.com/... eintragen.')
      setEditingLink(true)
      return
    }
    if (isSaunameister && !myContact) {
      setError('Für Ihre E-Mail-Adresse wurde kein Kontakt gefunden. Als Saunameister müssen Sie als Verantwortlicher eingetragen werden – bitte wenden Sie sich an einen Administrator.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const savedId = await saveUsage.mutateAsync({
        ...(isEdit ? { id } : {}),
        unit_id: form.unit_id || null,
        contact_id: form.contact_id || null,
        is_unlimited: form.is_unlimited,
        rental_period: form.rental_period || null,
        date_from: form.date_from || null,
        date_to: form.is_unlimited ? null : (form.date_to || null),
        rent_actual: form.rent_actual ? parseFloat(form.rent_actual) : null,
        handover_date: form.handover_date || null,
        handover_time: form.handover_time || null,
        handover_notes: form.handover_notes || null,
        handover_by_contact_id: form.handover_by_contact_id || null,
        return_date: form.return_date || null,
        return_time: form.return_time || null,
        return_notes: form.return_notes || null,
        return_by_contact_id: form.return_by_contact_id || null,
        children_count: parseInt(form.children_count) || 0,
        adults_count: parseInt(form.adults_count) || 0,
        is_active: form.is_active,
        is_firmly_booked: form.is_firmly_booked,
        notes: form.notes || null,
        show_in_calendar: form.show_in_calendar,
        calendar_comment: form.calendar_comment || null,
        link_url: normalizeUrl(form.link_url),
        link_label: normalizeUrl(form.link_url) ? (form.link_label.trim() || null) : null,
        responsible_contact_id: isSaunameister ? (myContact?.id ?? null) : (form.responsible_contact_id || null),
      })
      // Auf der Seite bleiben; neue Nutzung wird direkt im Bearbeiten-Modus weitergeführt
      if (!isEdit && savedId) {
        navigate(`/properties/usages/${savedId}/edit`, { replace: true, state: location.state })
      }
      setJustSaved(true)
      setTimeout(() => setJustSaved(false), 3000)
    } catch (err: any) {
      setError(err.message ?? 'Fehler beim Speichern')
    } finally {
      setSaving(false)
    }
  }

  // Beleginhalt öffnen (Vorbelegung gilt nur, wenn noch kein Entwurf gespeichert ist)
  const openBeleginhalt = () => {
                    const selectedUnit = units.find(u => u.id === form.unit_id)
                    const adults = parseInt(form.adults_count) || 0
                    const children = parseInt(form.children_count) || 0
                    const persons = adults + children
                    const dateFrom = form.date_from ? new Date(form.date_from) : null
                    const dateTo = form.date_to ? new Date(form.date_to) : null
                    const nights = dateFrom && dateTo
                      ? Math.max(1, Math.round((dateTo.getTime() - dateFrom.getTime()) / 86400000))
                      : 1
                    const quantity = persons > 0 ? nights * persons : nights
                    const initialItems = selectedUnit?.article_id ? [{
                      article_id: selectedUnit.article_id,
                      unit_name: selectedUnit.name ?? undefined,
                      unit_short_code: selectedUnit.short_code ?? undefined,
                      unit_area_name: (selectedUnit as any).area?.name ?? undefined,
                      unit_location: selectedUnit.location ?? undefined,
                      quantity,
                    }] : []
                    navigate(`/properties/usages/${id}/beleginhalt`, {
                      state: {
                        usage_id: id,
                        contact_id: form.contact_id || undefined,
                        service_from: form.date_from || undefined,
                        service_to: form.date_to || undefined,
                        subject_line2: (() => {
                          const name = (selectedUnit?.name ?? '').trim()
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
                        returnTo: id ? `/properties/usages/${id}/edit` : undefined,
                      }
                    })
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Header */}
      {/* Header */}
<div className="flex items-center gap-4 mb-6">
  <Button
  variant="ghost"
  size="icon"
  onClick={() => fromCalendar
    ? navigate('/calendar', { state: { calendarDate } })
    : navigate(returnTo ?? '/properties/usages')
  }
>
  <ArrowLeft className="h-4 w-4" />
</Button>
  <div>
    <h1 className="text-3xl font-bold text-gray-900">
      {isEdit ? 'Nutzung bearbeiten' : 'Neue Nutzung'}
    </h1>
    {fromCalendar && (
  <button
    onClick={() => navigate('/calendar', { state: { calendarDate } })}
    className="text-sm text-blue-600 hover:underline mt-0.5"
  >
    ← Zurück zum Kalender
  </button>
)}
  </div>
</div>

      {isSaunaReadOnly && (
        <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-md text-sm">
          Diese Nutzung wurde von einer anderen Person angelegt. Sie können sie nur lesen, nicht bearbeiten.
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-sm">
          {error}
        </div>
      )}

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

      <div className="grid gap-6">

        {/* Interner Chat – ganz oben (bewusst außerhalb des gesperrten Bereichs: eigene Rechteprüfung) */}
        <UsageChat usageId={isEdit ? id : undefined} />

        {/* Lesemodus: alle Felder sperren (display: contents → Layout bleibt unverändert) */}
        <fieldset disabled={isReadOnly || isSaunaReadOnly} className="contents">

        {/* Einheit & Nutzer */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Einheit & Nutzer</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {/* Einheit */}
            <div>
              <div className="flex items-center justify-between">
                <Label>Einheit *</Label>
                {!form.unit_id && (
                  <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyAvailableUnits}
                      onChange={e => setOnlyAvailableUnits(e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300"
                    />
                    Nur verfügbare Einheiten anzeigen
                  </label>
                )}
              </div>
              <div className="mt-1 space-y-2">
                {!form.unit_id && (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      placeholder="Einheit suchen..."
                      value={unitSearch}
                      onChange={e => setUnitSearch(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                )}
                {form.unit_id && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.open(`/properties/units/${form.unit_id}/edit`, '_blank')}
                      className="flex-1 text-left text-sm text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-2 rounded transition-colors"
                      title="Einheit in neuem Tab bearbeiten"
                    >
                      ✅ {getUnitName(form.unit_id)}
                    </button>
                    {!isSaunameister && (
                      <button
                        type="button"
                        onClick={() => set('unit_id', '')}
                        className="text-gray-400 hover:text-red-500 transition-colors"
                        title="Einheit entfernen"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
                {!form.unit_id && unitSearch && (
                  <div className="border rounded-md bg-white shadow-sm max-h-48 overflow-y-auto">
                    {filteredUnits.length === 0 && (
                      <div className="px-3 py-2 text-sm text-gray-400">
                        Keine {onlyAvailableUnits ? 'verfügbaren ' : ''}Einheiten gefunden
                      </div>
                    )}
                    {filteredUnits.slice(0, 20).map(u => (
                      <button
                        key={u.id}
                        onClick={() => { set('unit_id', u.id); setUnitSearch('') }}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50 text-sm border-b last:border-0"
                      >
                        <span className="font-mono text-xs text-gray-400 mr-2">
                          {u.short_code}
                        </span>
                        <span className="font-medium">{u.name ?? u.location}</span>
                        {u.area && (
                          <span className="text-gray-400 ml-2 text-xs">{u.area.name}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Personen / Nutzer – nur wenn die Einheit Betten bzw. Nutzerplätze hat */}
            {form.unit_id && (unitHasBeds || unitHasUsers) && (
              unitHasUsers ? (
                /* Raumeinheit (z. B. Sauna): nur Nutzeranzahl */
                <div className="max-w-xs">
                  <Label>
                    Anzahl Nutzer
                    {unitMaxUsers > 0 && (
                      <span className="text-gray-400 font-normal ml-1">(max. {unitMaxUsers})</span>
                    )}
                  </Label>
                  <Input
                    className="mt-1"
                    type="number"
                    min="0"
                    max={unitMaxUsers > 0 ? unitMaxUsers : undefined}
                    value={form.adults_count}
                    onChange={e => set('adults_count', e.target.value)}
                  />
                </div>
              ) : (
                /* Betten-Einheit: Erwachsene + Kinder */
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Erwachsene (14–90)</Label>
                    <Input className="mt-1" type="number" min="0"
                      value={form.adults_count} onChange={e => set('adults_count', e.target.value)} />
                  </div>
                  <div>
                    <Label>Kinder (4–13)</Label>
                    <Input className="mt-1" type="number" min="0"
                      value={form.children_count} onChange={e => set('children_count', e.target.value)} />
                  </div>
                </div>
              )
            )}

            {/* Nutzer/Kontakt */}
            <div>
              <div className="flex items-center justify-between">
                <Label>Nutzer (Kontakt)</Label>
                {!form.contact_id && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-2 h-7 text-xs"
                    onClick={() => navigate('/contacts/new', {
                      state: {
                        returnTo: id ? `/properties/usages/${id}/edit` : '/properties/usages/new',
                        returnState: {
                          savedForm: form,
                          ...(fromCalendar ? { from: 'calendar', calendarDate } : {}),
                        },
                        defaultContactType: 'Mieter',
                      }
                    })}
                    title="Neuen Kontakt anlegen und zurückkehren"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Neuer Nutzer
                  </Button>
                )}
              </div>
              <div className="mt-1 space-y-2">
                {!form.contact_id && (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      placeholder="Kontakt suchen..."
                      value={contactSearch}
                      onChange={e => setContactSearch(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                )}
                {form.contact_id && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.open(`/contacts/${form.contact_id}/edit`, '_blank')}
                      className="flex-1 text-left text-sm text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-2 rounded transition-colors"
                      title="Kontakt in neuem Tab bearbeiten"
                    >
                      ✅ {getContactName(form.contact_id)}
                    </button>
                    <button
                      type="button"
                      onClick={() => set('contact_id', '')}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                      title="Kontakt entfernen"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
                {!form.contact_id && contactSearch && (
                  <div className="border rounded-md bg-white shadow-sm max-h-48 overflow-y-auto">
                    {filteredContacts.slice(0, 20).map(c => (
                      <button
                        key={c.id}
                        onClick={() => { set('contact_id', c.id); setContactSearch('') }}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50 text-sm border-b last:border-0"
                      >
                        <span className="font-medium">
                          {c.is_company
                            ? c.company_name
                            : [c.first_name, c.last_name].filter(Boolean).join(' ')}
                        </span>
                        {c.email_main && (
                          <span className="text-gray-400 ml-2 text-xs">{c.email_main}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Verantwortlicher Mitarbeiter */}
            <div>
              <Label className="flex items-center gap-1.5">
                <UserCog className="h-3.5 w-3.5 text-gray-400" />
                Verantwortlicher
                <span className="text-xs font-normal text-gray-400 ml-1">(Mitarbeiter)</span>
              </Label>
              {form.responsible_contact_id ? (
                <div className="mt-1 flex items-center gap-2">
                  <span className="flex-1 text-sm font-medium text-gray-800 bg-indigo-50 border border-indigo-100 rounded-md px-3 py-2">
                    {(() => {
                      const emp = employees.find(e => e.id === form.responsible_contact_id)
                        ?? (myContact?.id === form.responsible_contact_id ? myContact : null)
                        ?? (existing as any)?.responsible_contact
                      return emp ? [emp.first_name, emp.last_name].filter(Boolean).join(' ') : '–'
                    })()}
                  </span>
                  {!isReadOnly && !isSaunameister && (
                    <button
                      type="button"
                      title="Verantwortlichen ändern"
                      className="p-2 rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
                      onClick={() => set('responsible_contact_id', '')}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ) : !isReadOnly && !isSaunameister ? (
                <select
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  value=""
                  onChange={e => set('responsible_contact_id', e.target.value)}
                >
                  <option value="">— Mitarbeiter auswählen —</option>
                  {employees.map(e => (
                    <option key={e.id} value={e.id}>
                      {[e.first_name, e.last_name].filter(Boolean).join(' ')}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            {/* Link (z. B. Vertrag in Google Drive) */}
            <div>
              <Label>Link</Label>
              {(() => {
                const safeUrl = normalizeUrl(form.link_url)
                const showInputs = editingLink || !safeUrl
                if (!showInputs && safeUrl) {
                  return (
                    <div className="mt-1 flex items-center gap-2">
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-sm text-blue-700 hover:underline bg-blue-50 px-3 py-2 rounded"
                        title={safeUrl}
                      >
                        <ExternalLink className="h-4 w-4" />
                        {form.link_label.trim() || safeUrl}
                      </a>
                      <Button
                        type="button" variant="ghost" size="icon" className="h-8 w-8"
                        title="Link bearbeiten" onClick={() => setEditingLink(true)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </div>
                  )
                }
                return (
                  <div className="mt-1 grid grid-cols-2 gap-3">
                    <div className="relative">
                      <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                      <Input
                        className="pl-10"
                        placeholder="Bezeichnung, z. B. Mietvertrag"
                        value={form.link_label}
                        onChange={e => set('link_label', e.target.value)}
                      />
                    </div>
                    <Input
                      placeholder="https://drive.google.com/..."
                      value={form.link_url}
                      onChange={e => set('link_url', e.target.value)}
                      onBlur={() => { if (normalizeUrl(form.link_url)) setEditingLink(false) }}
                    />
                  </div>
                )
              })()}
            </div>
          </CardContent>
        </Card>

        {/* Zeitraum */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Zeitraum & Konditionen</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div className="h-10 flex items-center">
                <ToggleButton field="is_unlimited" label="Unbefristet" />
              </div>
              <div className="flex-1 min-w-[160px]">
                <Label>Zeitraum</Label>
                <Select value={form.rental_period} onValueChange={v => set('rental_period', v)}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RENTAL_PERIODS.map(p => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 min-w-[140px]">
                <Label>Miete IST (€)</Label>
                <Input className="mt-1" type="number" placeholder="z.B. 350"
                  value={form.rent_actual} onChange={e => set('rent_actual', e.target.value)} />
              </div>
            </div>

            <div>
              <Label>Berechnete Miete (€)</Label>
              <div className="mt-1 px-3 py-2 rounded-md border border-green-200 bg-green-50 text-green-800 font-medium text-sm min-h-10 flex items-center">
                {calcRent() ? `${calcRent().replace('.', ',')} €` : '–'}
              </div>
              {form.rental_period === 'pro Tag und Person' && !unitHasUsers && (
                <p className="text-xs text-gray-400 mt-1">
                  Kinder zählen mit halbem Satz · Erw. {form.adults_count || 0} + Kinder {form.children_count || 0} × 0,5 = {(
                    (parseInt(form.adults_count) || 0) + (parseInt(form.children_count) || 0) * 0.5
                  )} Pers.
                </p>
              )}
            </div>

            {!showDatePicker && form.date_from && form.date_to && !form.is_unlimited ? (
              /* Kompakte Anzeige nach Auswahl (wie beim Gastro-Event) */
              <div>
                <Label>Nutzungszeitraum</Label>
                <button
                  type="button"
                  onClick={() => setShowDatePicker(true)}
                  className="mt-1 w-full flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-background text-sm hover:bg-gray-50 transition-colors text-left"
                  title="Zeitraum ändern"
                >
                  <CalendarDays className="h-4 w-4 text-indigo-400 shrink-0" />
                  <span className="flex-1 font-medium text-gray-800">
                    {formatDateDE(form.date_from)} – {formatDateDE(form.date_to)}
                  </span>
                  <Pencil className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                </button>
              </div>
            ) : (
              <DateRangePicker
                dateFrom={form.date_from}
                dateTo={form.date_to}
                disabled={form.is_unlimited}
                onChange={(from, to) => {
                  setForm(f => ({ ...f, date_from: from, date_to: to }))
                  // Automatisch einklappen sobald beide Daten gesetzt sind
                  if (from && to) setShowDatePicker(false)
                }}
              />
            )}

            {/* Notizen */}
            <div>
              <Label>Notizen</Label>
              <textarea
                className="mt-1 w-full min-h-20 p-3 rounded-md border border-input bg-background text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Interne Notizen zur Nutzung..."
                value={form.notes}
                onChange={e => set('notes', e.target.value)}
              />
            </div>

            {/* Kalender: Anzeige + Notizen im Kalender nebeneinander */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="h-10 flex items-center">
                <ToggleButton field="show_in_calendar" label="Im Kalender anzeigen" />
              </div>
              <div>
                <Label>Notizen im Kalender</Label>
                <textarea
                  className="mt-1 w-full min-h-10 p-2 rounded-md border border-input bg-background text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  placeholder="Wird im Kalender angezeigt..."
                  value={form.calendar_comment}
                  onChange={e => set('calendar_comment', e.target.value)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Beleginhalt (nicht für Saunameister) */}
        {!isSaunameister && (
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
              isFirmlyBooked={form.is_firmly_booked}
              onToggleFirmlyBooked={val => {
                set('is_firmly_booked', val)
                if (isEdit) saveUsage.mutate({ id, is_firmly_booked: val })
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
        )}

        {/* Dokumente & Verträge */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-blue-500" />
              Dokumente &amp; Verträge
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {form.link_url && normalizeUrl(form.link_url) ? (
              <div className="space-y-2">
                <a
                  href={normalizeUrl(form.link_url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm text-blue-700 hover:underline bg-blue-50 px-3 py-2 rounded w-full"
                >
                  <ExternalLink className="h-4 w-4 shrink-0" />
                  Ordner öffnen →
                </a>
                <div>
                  <Label className="flex items-center gap-1.5 text-xs text-gray-500">
                    <Link2 className="h-3 w-3" />
                    Link
                  </Label>
                  <Input
                    value={form.link_url}
                    onChange={e => set('link_url', e.target.value)}
                    placeholder="https://..."
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">Bezeichnung</Label>
                  <Input
                    value={form.link_label}
                    onChange={e => set('link_label', e.target.value)}
                    placeholder="z.B. Mietvertrag"
                    className="mt-1 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 w-full justify-center"
                  disabled={creatingFolder || !form.unit_id || !baseFolder}
                  onClick={handleCreateFolder}
                >
                  {creatingFolder
                    ? <><Loader2 className="h-4 w-4 animate-spin" /> Verzeichnis wird erstellt…</>
                    : <><FolderPlus className="h-4 w-4" /> Verzeichnis erstellen</>}
                </Button>
                {!baseFolder && (
                  <p className="text-xs text-amber-600">Kein Basisordner konfiguriert (Setup → Verzeichnis Dokumente)</p>
                )}
                {!form.unit_id && (
                  <p className="text-xs text-gray-400">Zuerst eine Einheit auswählen</p>
                )}
                {folderError && (
                  <p className="text-xs text-red-600">{folderError}</p>
                )}
                <div>
                  <Label className="flex items-center gap-1.5 text-xs text-gray-500">
                    <Link2 className="h-3 w-3" />
                    Oder Link manuell eintragen
                  </Label>
                  <Input
                    value={form.link_url}
                    onChange={e => set('link_url', e.target.value)}
                    placeholder="https://drive.google.com/..."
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
        <HandoverReturnCards singleRow values={form} onChange={(f, v) => set(f, v)} />

        </fieldset>

        {/* Speichern */}
        <div className="flex justify-end gap-3 pb-6">
          <div className="flex items-center gap-3">
            {(isReadOnly || isSaunaReadOnly) && (
              <span className="text-sm text-amber-600 flex items-center gap-1.5">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                {isSaunaReadOnly ? 'Nur lesen' : 'Keine Schreibberechtigung'}
              </span>
            )}
            {justSaved && <span className="text-sm text-green-600">✓ Gespeichert</span>}
            <Button variant="outline" onClick={() => navigate(returnTo ?? '/properties/usages')}>
              {(isReadOnly || isSaunaReadOnly) ? 'Schließen' : 'Zurück zur Übersicht'}
            </Button>
            {!isReadOnly && !isSaunaReadOnly && (
              <Button onClick={handleSave} disabled={saving} className="gap-2">
                <Save className="h-4 w-4" />
                {saving ? 'Wird gespeichert...' : 'Nutzung speichern'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
