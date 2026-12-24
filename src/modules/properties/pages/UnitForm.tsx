import { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { usePropertyUnit, usePropertyAreas, useSavePropertyUnit, useDeletePropertyUnit, usePropertyUsages } from '@/modules/properties/hooks/useProperties'
import { useIsAdmin, useCanWrite } from '@/hooks/usePermissions'
import { useArticles } from '@/modules/documents/hooks/useDocuments'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ArrowLeft, Save, Upload, X, Trash2, ExternalLink, Users, User } from 'lucide-react'
import FolderPicker from '@/components/FolderPicker'
import UnitEquipmentCard from '../components/UnitEquipmentCard'
import LinkedTodos from '@/modules/todo/components/LinkedTodos'

const RENTAL_PERIODS = ['pro Woche', 'pro Monat', 'einmalig', 'pro Tag', 'pro Nacht']
const CLEANING_STATUSES = ['gereinigt', 'zu reinigen', 'in Reinigung']
const CLEANING_CYCLES = ['bei Auszug', 'auf Anweisung', 'wöchentlich', 'täglich']

export default function UnitForm() {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEdit = !!id
  const { data: existing } = usePropertyUnit(id ?? '')
  const { data: areas } = usePropertyAreas()
  const saveUnit = useSavePropertyUnit()
  const deleteUnit = useDeletePropertyUnit()
  const isAdmin = useIsAdmin()
  const canWrite = useCanWrite()
  const isReadOnly = !canWrite
  const { data: articles = [] } = useArticles()
  const floorPlanInputRef = useRef<HTMLInputElement>(null)

  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [floorPlanPreview, setFloorPlanPreview] = useState<string | null>(null)
  const [showFolderPicker, setShowFolderPicker] = useState(false)
  const [showAllUsages, setShowAllUsages] = useState(false)
  const [showFutureUsages, setShowFutureUsages] = useState(false)

  const { data: unitUsages = [] } = usePropertyUsages(isEdit ? id : undefined)

  const filteredUnitUsages = useMemo(() => {
    if (!showAllUsages && !showFutureUsages) return []
    if (showAllUsages) return unitUsages
    if (showFutureUsages) {
      const today = new Date().toISOString().slice(0, 10)
      return unitUsages.filter(u => u.date_to >= today)
    }
    return []
  }, [unitUsages, showAllUsages, showFutureUsages])

  const [form, setForm] = useState({
    nr: '',
    name: '',
    short_code: '',
    short_code_old: '',
    area_id: '',
    location: '',
    location_geo: '',
    rental_period: 'pro Woche',
    cleaning_status: '',
    cleaning_cycle: '',
    cleaning_notes: '',
    rent_target: '',
    daily_rate_per_person: '',
    rent_calculated_weekly: '',
    rent_total: '',
    rent_cold: '',
    operating_costs: '',
    heating_costs: '',
    land_price_share: '',
    color: '',
    rooms: '',
    max_persons: '',       // = Betten
    sqm_measured: '',
    has_terrace: false,
    has_garden: false,
    is_rentable: true,
    rooms_with_wc: '',     // = Badezimmer
    max_extra_beds: '',    // = Max. Aufbettung auf
    max_users: '',         // = Max. Nutzerzahl (für Räume ohne Betten)
    extra_beds_delivery: '', // = Küchen
    extra_beds_couch: '',
    hallways: '',          // = Flure (neues Feld, nur im State; DB-Spalte ggf. noch anlegen)
    property_notes: '',    // = Anmerkungen zu den Eigenschaften der Einheit
    magic_plan: '',
    floor_plan: '',
    notes: '',
    document_folder: '',
    article_id: '',
  })

  // Automatische Berechnung: Berechnet pro Woche
  const calcWeeklyRent = (): string => {
    const target = parseFloat(form.rent_target)
    if (!form.rent_target || isNaN(target)) return ''
    switch (form.rental_period) {
      case 'pro Woche':  return target.toFixed(2)
      case 'pro Monat':  return (target / 4.33).toFixed(2)
      case 'pro Tag':    return (target * 7).toFixed(2)
      case 'pro Nacht':  return (target * 7).toFixed(2)
      default:           return ''
    }
  }

  const isMonthly = form.rental_period === 'pro Monat'

  useEffect(() => {
    if (!existing) return
    setForm({
      nr: existing.nr?.toString() ?? '',
      name: existing.name ?? '',
      short_code: existing.short_code ?? '',
      short_code_old: existing.short_code_old ?? '',
      area_id: existing.area_id ?? '',
      location: existing.location ?? '',
      location_geo: existing.location_geo ?? '',
      rental_period: existing.rental_period ?? 'pro Woche',
      cleaning_status: existing.cleaning_status ?? '',
      cleaning_cycle: existing.cleaning_cycle ?? '',
      cleaning_notes: existing.cleaning_notes ?? '',
      rent_target: existing.rent_target?.toString() ?? '',
      daily_rate_per_person: existing.daily_rate_per_person?.toString() ?? '',
      rent_calculated_weekly: existing.rent_calculated_weekly?.toString() ?? '',
      rent_total: existing.rent_total?.toString() ?? '',
      rent_cold: existing.rent_cold?.toString() ?? '',
      operating_costs: existing.operating_costs?.toString() ?? '',
      heating_costs: existing.heating_costs?.toString() ?? '',
      land_price_share: existing.land_price_share?.toString() ?? '',
      color: existing.color ?? '',
      rooms: existing.rooms?.toString() ?? '',
      max_persons: existing.max_persons?.toString() ?? '',
      sqm_measured: existing.sqm_measured?.toString() ?? '',
      has_terrace: existing.has_terrace ?? false,
      has_garden: existing.has_garden ?? false,
      is_rentable: existing.is_rentable ?? true,
      rooms_with_wc: existing.rooms_with_wc?.toString() ?? '',
      max_extra_beds: existing.max_extra_beds?.toString() ?? '',
      max_users: (existing as any).max_users?.toString() ?? '',
      extra_beds_delivery: existing.extra_beds_delivery?.toString() ?? '',
      extra_beds_couch: existing.extra_beds_couch?.toString() ?? '',
      hallways: '',
      property_notes: '',
      magic_plan: existing.magic_plan ?? '',
      floor_plan: existing.floor_plan ?? '',
      notes: existing.notes ?? '',
      document_folder: existing.document_folder ?? '',
      article_id: existing.article_id ?? '',
    })
    if (existing.floor_plan) setFloorPlanPreview(existing.floor_plan)
  }, [existing])


  const set = (field: string, value: string | boolean) =>
    setForm(prev => ({ ...prev, [field]: value }))

  const num = (val: string) => val ? parseFloat(val) : null
  const int = (val: string) => val ? parseInt(val) : null

  const toggle = (field: string) => {
    const newVal = !(form[field as keyof typeof form])
    setForm(prev => ({ ...prev, [field]: newVal }))
    // Auto-Save für boolesche Felder bei bestehenden Einheiten
    if (isEdit) saveUnit.mutate({ id, [field]: newVal } as any)
  }

  const handleFloorPlanFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const result = ev.target?.result as string
      setFloorPlanPreview(result)
      set('floor_plan', file.name)
    }
    reader.readAsDataURL(file)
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

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      await saveUnit.mutateAsync({
        ...(isEdit ? { id } : {}),
        nr: int(form.nr),
        name: form.name || null,
        short_code: form.short_code || null,
        short_code_old: form.short_code_old || null,
        area_id: form.area_id || null,
        location: form.location || null,
        location_geo: form.location_geo || null,
        rental_period: form.rental_period || null,
        cleaning_status: form.cleaning_status || null,
        cleaning_cycle: form.cleaning_cycle || null,
        cleaning_notes: form.cleaning_notes || null,
        // Bei monatlicher Miete: rent_target = Gesamtmiete (rent_total), sonst manueller Wert
        rent_target: isMonthly ? num(form.rent_total) : num(form.rent_target),
        daily_rate_per_person: num(form.daily_rate_per_person),
        rent_calculated_weekly: num(calcWeeklyRent()),
        rent_total: num(form.rent_total),
        rent_cold: num(form.rent_cold),
        operating_costs: num(form.operating_costs),
        heating_costs: num(form.heating_costs),
        land_price_share: num(form.land_price_share),
        color: form.color || null,
        rooms: int(form.rooms),
        max_persons: int(form.max_persons),
        sqm_measured: num(form.sqm_measured),
        has_terrace: form.has_terrace,
        has_garden: form.has_garden,
        is_rentable: form.is_rentable,
        rooms_with_wc: int(form.rooms_with_wc),
        max_extra_beds: int(form.max_extra_beds),
        max_users: int((form as any).max_users),
        extra_beds_delivery: int(form.extra_beds_delivery),
        extra_beds_couch: int(form.extra_beds_couch),
        magic_plan: form.magic_plan || null,
        floor_plan: form.floor_plan || null,
        notes: form.notes || null,
        document_folder: form.document_folder || null,
        article_id: form.article_id || null,
      })
      navigate('/properties/units')
    } catch (err: any) {
      setError(err.message ?? 'Fehler beim Speichern')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!id) return
    try {
      setDeleting(true)
      await deleteUnit.mutateAsync(id)
      navigate('/properties/units')
    } catch (err: any) {
      setError(err.message ?? 'Fehler beim Löschen')
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
    <div className="p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate('/properties/units')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-3xl font-bold text-gray-900">
          {isEdit ? 'Einheit bearbeiten' : 'Neue Einheit'}
        </h1>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-sm">
          {error}
        </div>
      )}

      {/* Meta: erstellt/geändert durch */}
      {isEdit && existing && (
        <div className="flex justify-end gap-4 text-xs text-gray-400 mb-2 -mt-2">
          {(existing as any).created_by_name && (
            <span>Einheit erstellt von <span className="text-gray-600">{(existing as any).created_by_name}</span></span>
          )}
          {(existing as any).updated_by_name && (
            <span>zuletzt geändert von <span className="text-gray-600">{(existing as any).updated_by_name}</span></span>
          )}
        </div>
      )}

      <div className="grid gap-6">

        {/* ToDo – ganz oben */}
        <LinkedTodos unitId={isEdit ? id : undefined} />

        {/* Basisdaten */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Basisdaten</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {/* Nummer und Kürzel alt entfernt aus diesem Bereich → nur Kürzel + Name + Bereich + Lage */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Kürzel</Label>
                <Input className="mt-1" placeholder="z.B. B101"
                  value={form.short_code} onChange={e => set('short_code', e.target.value)} />
              </div>
              <div>
                <Label>Name</Label>
                <Input className="mt-1" placeholder="z.B. Bella"
                  value={form.name} onChange={e => set('name', e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Bereich *</Label>
                <Select value={form.area_id} onValueChange={v => set('area_id', v)}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Bereich wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {areas?.map(a => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Lage</Label>
                <Input className="mt-1" placeholder="z.B. 1. OG 1. Einheit"
                  value={form.location} onChange={e => set('location', e.target.value)} />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Eigenschaften */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Eigenschaften</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Zimmer</Label>
                <Input className="mt-1" type="number" placeholder="z.B. 2"
                  value={form.rooms} onChange={e => set('rooms', e.target.value)} />
              </div>
              <div>
                <Label>Betten</Label>
                <Input className="mt-1" type="number" placeholder="z.B. 4"
                  value={form.max_persons} onChange={e => set('max_persons', e.target.value)} />
              </div>
              <div>
                <Label>Fläche (m²)</Label>
                <Input className="mt-1" type="number" placeholder="z.B. 44"
                  value={form.sqm_measured} onChange={e => set('sqm_measured', e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <div>
                <Label>Badezimmer</Label>
                <Input className="mt-1" type="number"
                  value={form.rooms_with_wc} onChange={e => set('rooms_with_wc', e.target.value)} />
              </div>
              <div>
                <Label>Küchen</Label>
                <Input className="mt-1" type="number"
                  value={form.extra_beds_delivery} onChange={e => set('extra_beds_delivery', e.target.value)} />
              </div>
              <div>
                <Label>Flure</Label>
                <Input className="mt-1" type="number"
                  value={form.hallways} onChange={e => set('hallways', e.target.value)} />
              </div>
              <div>
                <Label>Max. Aufbettung auf</Label>
                <Input className="mt-1" type="number"
                  value={form.max_extra_beds} onChange={e => set('max_extra_beds', e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Max. Nutzerzahl</Label>
                <Input className="mt-1" type="number" placeholder="z.B. 30"
                  value={(form as any).max_users} onChange={e => set('max_users' as any, e.target.value)} />
                <p className="text-xs text-gray-400 mt-1">Für Räume ohne Betten (z.B. Seminarraum)</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-6 pt-2">
              <ToggleButton field="has_terrace" label="Terrasse" />
              <ToggleButton field="has_garden" label="Garten" />
              <ToggleButton field="is_rentable" label="Mietbar" />
            </div>

            {/* Grundriss Upload */}
            <div>
              <Label>Grundriss</Label>
              <div className="mt-1 space-y-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => floorPlanInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4" />
                    Grafik hochladen
                  </Button>
                  {floorPlanPreview && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1 text-red-500 hover:text-red-600"
                      onClick={() => { setFloorPlanPreview(null); set('floor_plan', '') }}
                    >
                      <X className="h-4 w-4" />
                      Entfernen
                    </Button>
                  )}
                </div>
                <input
                  ref={floorPlanInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFloorPlanFile}
                />
                {floorPlanPreview && (
                  <div className="mt-2 border rounded-md overflow-hidden max-w-xs">
                    <img
                      src={floorPlanPreview}
                      alt="Grundriss Vorschau"
                      className="w-full h-auto object-contain"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Anmerkungen Eigenschaften */}
            <div>
              <Label>Anmerkungen zu den Eigenschaften der Einheit</Label>
              <textarea
                className="mt-1 w-full min-h-20 p-3 rounded-md border border-input bg-background text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Anmerkungen zu den Eigenschaften..."
                value={form.property_notes}
                onChange={e => set('property_notes', e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Preise */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Preise & Konditionen</CardTitle></CardHeader>
          <CardContent className="space-y-4">

            {/* Zeitraum SOLL immer sichtbar */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Zeitraum SOLL</Label>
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

              {/* Miete SOLL nur wenn NICHT monatlich */}
              {!isMonthly && (
                <div>
                  <Label>Miete SOLL (€)</Label>
                  <Input className="mt-1" type="number" placeholder="z.B. 200"
                    value={form.rent_target} onChange={e => set('rent_target', e.target.value)} />
                </div>
              )}
            </div>

            {/* Tagesmiete + Berechnet pro Woche: nur wenn NICHT monatlich */}
            {!isMonthly && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Tagesmiete p.P. SOLL (€)</Label>
                  <Input className="mt-1" type="number"
                    value={form.daily_rate_per_person} onChange={e => set('daily_rate_per_person', e.target.value)} />
                </div>
                <div>
                  <Label>Berechnet pro Woche (€)</Label>
                  <Input
                    className="mt-1 bg-gray-50 text-gray-700"
                    type="number"
                    readOnly
                    value={calcWeeklyRent()}
                    placeholder="—"
                  />
                </div>
              </div>
            )}

            {/* Monatliche Felder: kalt, BK/HK/Strom, Gesamt – nur wenn monatlich */}
            {isMonthly && (
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Kalt (€)</Label>
                  <Input className="mt-1" type="number"
                    value={form.rent_cold} onChange={e => set('rent_cold', e.target.value)} />
                </div>
                <div>
                  <Label>BK/HK/Strom (€)</Label>
                  <Input className="mt-1" type="number"
                    value={form.operating_costs} onChange={e => set('operating_costs', e.target.value)} />
                </div>
                <div>
                  <Label>Gesamt (€)</Label>
                  <Input className="mt-1" type="number"
                    value={form.rent_total} onChange={e => set('rent_total', e.target.value)} />
                </div>
              </div>
            )}

            {/* Stammartikel */}
            <div>
              <Label>Stammartikel</Label>
              <Select
                value={form.article_id || '__none__'}
                onValueChange={v => set('article_id', v === '__none__' ? '' : v)}
                disabled={isReadOnly}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Kein Artikel verknüpft" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">– kein Artikel –</SelectItem>
                  {articles.map(a => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}{a.gross_price != null ? ` (${a.gross_price.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €)` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                Wird beim Erstellen eines Belegs für diese Einheit vorgeschlagen.
              </p>
            </div>

          </CardContent>
        </Card>

        {/* Reinigung */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Reinigung</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Reinigungszustand</Label>
                <Select value={form.cleaning_status} onValueChange={v => set('cleaning_status', v)}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Status wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {CLEANING_STATUSES.map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Reinigungsturnus</Label>
                <Select value={form.cleaning_cycle} onValueChange={v => set('cleaning_cycle', v)}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Turnus wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {CLEANING_CYCLES.map(c => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Reinigung Anmerkungen</Label>
              <textarea
                className="mt-1 w-full min-h-20 p-3 rounded-md border border-input bg-background text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Anmerkungen zur Reinigung..."
                value={form.cleaning_notes}
                onChange={e => set('cleaning_notes', e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Ausstattung – nur bei bestehender Einheit */}
        {isEdit && id && <UnitEquipmentCard unitId={id} />}

        {/* Dokumente */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Dokumente</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Standard-Verzeichnis für Dokumente</Label>
              <p className="text-xs text-gray-400 mt-0.5 mb-2">
                Wird beim Erstellen von Dokumenten als Zielverzeichnis vorgeschlagen.
                Wenn leer, gilt das Standard-Verzeichnis aus dem Setup.
              </p>
              <div className="flex items-center gap-2">
                <Input
                  className="flex-1 font-mono text-sm bg-gray-50"
                  readOnly
                  placeholder="Kein Verzeichnis gesetzt (Standard aus Setup wird verwendet)"
                  value={form.document_folder}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2 flex-shrink-0"
                  onClick={() => setShowFolderPicker(true)}
                >
                  <Upload className="h-4 w-4" />
                  {form.document_folder ? 'Ändern' : 'Wählen'}
                </Button>
                {form.document_folder && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-red-500 hover:text-red-600 flex-shrink-0"
                    onClick={() => set('document_folder', '')}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Notizen */}
        <Card>
          <CardHeader><CardTitle className="text-lg">Notizen</CardTitle></CardHeader>
          <CardContent>
            <textarea
              className="w-full min-h-24 p-3 rounded-md border border-input bg-background text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Interne Notizen zur Einheit..."
              value={form.notes}
              onChange={e => set('notes', e.target.value)}
            />
          </CardContent>
        </Card>

        {/* Nutzungen dieser Einheit */}
        {isEdit && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Nutzungen</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Filter-Checkboxen */}
              <div className="flex items-center gap-6 mb-3">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showAllUsages}
                    onChange={e => {
                      setShowAllUsages(e.target.checked)
                      if (e.target.checked) setShowFutureUsages(false)
                    }}
                    className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                  />
                  <span className="text-sm text-gray-700">alle Nutzungen</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showFutureUsages}
                    onChange={e => {
                      setShowFutureUsages(e.target.checked)
                      if (e.target.checked) setShowAllUsages(false)
                    }}
                    className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                  />
                  <span className="text-sm text-gray-700">zukünftige Nutzungen</span>
                </label>
              </div>

              {/* Ergebnisliste */}
              {(showAllUsages || showFutureUsages) && filteredUnitUsages.length === 0 && (
                <p className="text-sm text-gray-400 italic py-2">Keine Nutzungen gefunden.</p>
              )}
              {filteredUnitUsages.length > 0 && (
                <div className="divide-y divide-gray-100 border border-gray-100 rounded-md overflow-hidden">
                  {filteredUnitUsages.map(usage => {
                    const isGroup = !!usage.group_usage_id
                    const contactName = usage.contact
                      ? usage.contact.is_company
                        ? usage.contact.company_name ?? ''
                        : [usage.contact.first_name, usage.contact.last_name].filter(Boolean).join(' ')
                      : null
                    const groupName = usage.group_usage?.name ?? null
                    const href = isGroup
                      ? `/properties/group-usages/${usage.group_usage_id}/edit`
                      : `/properties/usages/${usage.id}/edit`
                    return (
                      <button
                        key={usage.id}
                        type="button"
                        onClick={() => window.open(href, '_blank')}
                        className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-indigo-50 transition-colors group"
                      >
                        {isGroup
                          ? <Users className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                          : <User className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                        }
                        <div className="flex-1 min-w-0">
                          <span className="text-sm font-medium text-gray-800 truncate block">
                            {groupName ?? contactName ?? '—'}
                          </span>
                          <span className="text-xs text-gray-400">
                            {usage.date_from} – {usage.date_to}
                          </span>
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 text-gray-300 group-hover:text-indigo-400 shrink-0 transition-colors" />
                      </button>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Darstellung & Referenzen – nur für Administratoren, ganz unten */}
        {isAdmin && (
          <Card>
            <CardHeader><CardTitle className="text-lg">Darstellung & Referenzen</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Nummer</Label>
                  <Input className="mt-1" type="number" placeholder="z.B. 1"
                    value={form.nr} onChange={e => set('nr', e.target.value)} />
                </div>
                <div>
                  <Label>Kürzel alt</Label>
                  <Input className="mt-1" placeholder="Altes Kürzel"
                    value={form.short_code_old} onChange={e => set('short_code_old', e.target.value)} />
                </div>
                <div>
                  <Label>Lage (geo)</Label>
                  <Input className="mt-1" placeholder="z.B. 1. OG Nord"
                    value={form.location_geo} onChange={e => set('location_geo', e.target.value)} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Farbe</Label>
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      type="color"
                      value={form.color || '#e5e7eb'}
                      onChange={e => set('color', e.target.value)}
                      className="h-10 w-16 rounded border border-input cursor-pointer"
                    />
                    <Input
                      value={form.color}
                      onChange={e => set('color', e.target.value)}
                      placeholder="#e5e7eb"
                      className="flex-1"
                    />
                  </div>
                </div>
                <div>
                  <Label>MagicPlan Referenz</Label>
                  <Input className="mt-1" placeholder="z.B. 1301"
                    value={form.magic_plan} onChange={e => set('magic_plan', e.target.value)} />
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Speichern / Löschen */}
        <div className="flex justify-between items-center pb-6">
          {/* Löschen – nur Admin, nur bei bestehender Einheit */}
          <div>
            {isAdmin && isEdit && !confirmDelete && (
              <Button
                variant="outline"
                className="gap-2 text-destructive border-destructive hover:bg-destructive hover:text-white"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" />
                Einheit löschen
              </Button>
            )}
            {isAdmin && isEdit && confirmDelete && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-destructive font-medium">Wirklich löschen?</span>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="gap-2"
                >
                  <Trash2 className="h-4 w-4" />
                  {deleting ? 'Wird gelöscht...' : 'Ja, löschen'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>
                  Abbrechen
                </Button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {isReadOnly && (
              <span className="text-sm text-amber-600 flex items-center gap-1.5">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                Keine Schreibberechtigung
              </span>
            )}
            <Button variant="outline" onClick={() => navigate('/properties/units')}>
              {isReadOnly ? 'Schließen' : 'Abbrechen'}
            </Button>
            {!isReadOnly && (
              <Button onClick={handleSave} disabled={saving} className="gap-2">
                <Save className="h-4 w-4" />
                {saving ? 'Wird gespeichert...' : 'Einheit speichern'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>

      {showFolderPicker && (
        <FolderPicker
          initialPath={form.document_folder || '/'}
          onSelect={(path) => { set('document_folder', path); setShowFolderPicker(false) }}
          onClose={() => setShowFolderPicker(false)}
        />
      )}
    </>
  )
}
