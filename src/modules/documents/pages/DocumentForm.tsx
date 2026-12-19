import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import {
  useDocument, useDocumentTypes, useArticles,
  useCreateDocument, useUpdateDocument, useSaveDocumentItems,
  useDuplicateDocument, useDeleteDocument, useDocumentsByUsage, useDocumentsByGroupUsage, calcVatSummary, grossToNet, netToGross,
  type DocumentItem,
} from '@/modules/documents/hooks/useDocuments'
import {
  useKlauseln,
  useDocumentKlauseln,
  useAddDocumentKlausel,
  useRemoveDocumentKlausel,
  fetchKlauselIdsForArticles,
} from '@/modules/documents/hooks/useKlauseln'
import { useContacts } from '@/hooks/useContacts'
import { useIsSuperAdmin, useCanWrite } from '@/hooks/usePermissions'
import { useDocumentDraft, useSaveDocumentDraft, type DraftKind, type DraftContent } from '@/modules/documents/hooks/useDocumentDrafts'
import { usePropertyUsage, usePropertyUsages, useGroupUsage, useGroupUsages } from '@/modules/properties/hooks/useProperties'
import { useAppSettings } from '@/hooks/useAppSettings'
import { supabase } from '@/lib/supabase'
// PDF wird jetzt via generate-invoice-docx Edge Function erstellt (Word-Template → PDF)
// import { generateDocumentPdfBlob } from '@/modules/documents/pdf/DocumentPdf'
// import { buildZugferdXml } from '@/modules/documents/pdf/ZugferdXml'
// import { embedZugferdXml } from '@/modules/documents/pdf/embedZugferd'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import {
  ArrowLeft, Save, Plus, Trash2, Copy, FileText,
  Search, Loader2, Lock, ChevronDown, ChevronUp, Package, ScrollText, Check,
} from 'lucide-react'

type ItemDraft = {
  key: string        // lokaler Key für React
  description: string
  quantity: string
  gross_unit_price: string
  vat_rate: string
  article_id: string | null
}

function newItem(overrides?: Partial<ItemDraft>): ItemDraft {
  return {
    key: crypto.randomUUID(),
    description: '',
    quantity: '1',
    gross_unit_price: '',
    vat_rate: '19',
    article_id: null,
    ...overrides,
  }
}

function fmtEur(n: number) {
  return n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
}
// Zeitraum als Text für den Platzhalter <Zeitraum>: "01.01.2027 - 03.01.2027" (ein Tag: nur das Datum)
function formatPeriodText(from?: string | null, to?: string | null): string {
  const f = (s: string) => {
    const [y, m, d] = s.slice(0, 10).split('-')
    return `${d}.${m}.${y}`
  }
  if (from && to) return from === to ? f(from) : `${f(from)} - ${f(to)}`
  if (from) return f(from)
  return ''
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return '–'
  return new Date(iso).toLocaleDateString('de-DE')
}

/** Mehrzeiliges Bezeichnungsfeld: waechst automatisch mit dem Inhalt (auch beim Laden, Artikelwahl, Fensterbreite). */
function AutoGrowTextarea({ value, disabled, onChange }: {
  value: string
  disabled?: boolean
  onChange: (v: string) => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  const resize = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [])

  useLayoutEffect(() => { resize() }, [value, resize])

  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let lastW = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== lastW) { lastW = el.clientWidth; resize() }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [resize])

  return (
    <textarea
      ref={ref}
      value={value}
      disabled={disabled}
      rows={1}
      placeholder="Bezeichnung"
      className="text-sm w-full border border-input rounded-md px-3 py-2 resize-none overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring bg-background disabled:opacity-60 disabled:cursor-not-allowed"
      onChange={e => onChange(e.target.value)}
    />
  )
}

/** Eingabefeld "Lfd. Nr.": zeigt die aktuelle Position an; eine gültige Eingabe verschiebt die
 *  Position sofort, alle anderen rücken nach. Der Fokus bleibt dabei im Feld erhalten. */
function LfdNrInput({ pos, total, disabled, onMove }: {
  pos: number
  total: number
  disabled?: boolean
  onMove: (newPos: number) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(String(pos))
  const focused = useRef(false)
  const moving = useRef(false)

  // Anzeige an die tatsächliche Position angleichen (z. B. nach Löschen/Verschieben anderer Zeilen)
  useEffect(() => {
    setText(String(pos))
    if (moving.current) {
      // Zeile wurde im DOM verschoben → Fokus zurückholen
      moving.current = false
      inputRef.current?.focus()
      const len = String(pos).length
      inputRef.current?.setSelectionRange(len, len)
    }
  }, [pos, total])

  return (
    <Input
      ref={inputRef}
      value={text}
      disabled={disabled}
      inputMode="numeric"
      title="Laufende Nummer – Änderung verschiebt die Position"
      className="text-right text-sm w-16"
      onFocus={e => { focused.current = true; e.target.select() }}
      onBlur={() => {
        if (moving.current) return
        focused.current = false
        setText(String(pos))
      }}
      onChange={e => {
        const raw = e.target.value.replace(/\D/g, '')
        setText(raw)
        const n = parseInt(raw, 10)
        if (!raw || isNaN(n) || n < 1) return
        const target = Math.min(n, total)
        if (target !== pos) {
          moving.current = focused.current
          onMove(target)
        } else {
          setText(String(target))
        }
      }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur() } }}
    />
  )
}

export default function DocumentForm({ draftKind }: { draftKind?: DraftKind } = {}) {
  const navigate = useNavigate()
  const { id, ownerId } = useParams()
  // Beleginhalt-Modus: Inhalt wird als Entwurf zur Nutzung / zum Event gespeichert (noch kein Beleg)
  const isDraft = !!draftKind
  const location = useLocation()

  // Wenn aus Nutzung geöffnet: Kontext vorbelegen
  type InitialItem = {
    article_id: string
    unit_name?: string
    unit_short_code?: string
    unit_area_name?: string
    unit_location?: string
    quantity?: number
  }
  const prefill = location.state as {
    contact_id?: string
    service_from?: string
    service_to?: string
    subject_line2?: string
    usage_id?: string
    group_usage_id?: string
    document_type_id?: string
    initial_items?: InitialItem[]
    returnTo?: string
  } | null

  function substitutePlaceholders(template: string, unit: {
    unit_name?: string
    unit_short_code?: string
    unit_area_name?: string
    unit_location?: string
    period?: string
  }): string {
    return template
      .replace(/<Zeitraum>/g, unit.period ?? '')
      .replace(/<Name>/g, unit.unit_name ?? '')
      .replace(/<Kürzel>/g, unit.unit_short_code ?? '')
      .replace(/<Bereich>/g, unit.unit_area_name ?? '')
      .replace(/<Lage>/g, unit.unit_location ?? '')
  }

  const isEdit = !!id
  const { data: existing, isLoading } = useDocument(id ?? '')
  const { data: docTypes = [] } = useDocumentTypes()
  const { data: articles = [] } = useArticles()
  const { data: allKlauseln = [] } = useKlauseln()
  const { data: documentKlauseln = [], isSuccess: docKlauselLoaded } = useDocumentKlauseln(id)
  const addDocKlausel = useAddDocumentKlausel()
  const removeDocKlausel = useRemoveDocumentKlausel()
  const { data: contactResult } = useContacts('', 0, 500)
  const contacts = contactResult?.data ?? []
  const { data: appSettings } = useAppSettings([
    'documents_folder_rechnung',
    'documents_folder_angebot',
    'firma_name', 'firma_strasse', 'firma_plz', 'firma_ort', 'firma_land',
    'firma_steuernummer', 'firma_ustid', 'firma_bankname', 'firma_iban', 'firma_bic',
  ])

  const createDoc = useCreateDocument()
  const updateDoc = useUpdateDocument()
  const saveItems = useSaveDocumentItems()
  const duplicateDoc = useDuplicateDocument()
  const deleteDoc = useDeleteDocument()
  const { data: isSuperAdmin } = useIsSuperAdmin()
  const canWriteDraft = useCanWrite()
  const { data: draft, isLoading: draftLoading } = useDocumentDraft(draftKind ?? 'usage', isDraft ? ownerId : undefined)
  const saveDraft = useSaveDocumentDraft()
  const { data: usageDocs = [] } = useDocumentsByUsage(draftKind === 'usage' ? ownerId ?? '' : '')
  const { data: groupDocs = [] } = useDocumentsByGroupUsage(draftKind === 'group' ? ownerId ?? null : null)
  const draftDocs = draftKind === 'group' ? groupDocs : usageDocs
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null)

  // ─── Formularstate ──────────────────────────────────────────────────────────
  const [docTypeId, setDocTypeId] = useState(prefill?.document_type_id ?? '')
  const [contactId, setContactId] = useState(prefill?.contact_id ?? '')
  const [contactSearch, setContactSearch] = useState('')
  const [usageId, setUsageId] = useState(prefill?.usage_id ?? (draftKind === 'usage' ? ownerId ?? '' : ''))
  const [groupUsageId, setGroupUsageId] = useState(prefill?.group_usage_id ?? (draftKind === 'group' ? ownerId ?? '' : ''))
  const [usageSearch, setUsageSearch] = useState('')
  const [usageDropdownOpen, setUsageDropdownOpen] = useState(false)
  const [subjectLine2, setSubjectLine2] = useState(prefill?.subject_line2 ?? '')
  const [serviceFrom, setServiceFrom] = useState(prefill?.service_from ?? '')
  const [serviceTo, setServiceTo] = useState(prefill?.service_to ?? '')
  const [notes, setNotes] = useState('')
  const [klauselnActive, setKlauselnActive] = useState(false)
  const [selectedKlauselIds, setSelectedKlauselIds] = useState<Set<string>>(new Set())
  const [items, setItems] = useState<ItemDraft[]>([newItem()])
  const [showArticlePicker, setShowArticlePicker] = useState<string | null>(null)
  const [articleSearch, setArticleSearch] = useState('')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creatingPdf, setCreatingPdf] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [itemsInfo, setItemsInfo] = useState<string | null>(null)

  // Daten beim Bearbeiten laden
  useEffect(() => {
    if (!existing) return
    setDocTypeId(existing.document_type_id)
    setContactId(existing.contact_id ?? '')
    setUsageId(existing.usage_id ?? '')
    setGroupUsageId((existing as any).group_usage_id ?? '')
    setSubjectLine2(existing.subject_line2 ?? '')
    setServiceFrom(existing.service_from ?? '')
    setServiceTo(existing.service_to ?? '')
    setNotes(existing.notes ?? '')
    setKlauselnActive(existing.klauseln_active ?? false)
    if (existing.items && existing.items.length > 0) {
      setItems(existing.items.map(it => ({
        key: it.id,
        description: it.description,
        quantity: it.quantity.toString(),
        gross_unit_price: it.gross_unit_price.toString(),
        vat_rate: it.vat_rate.toString(),
        article_id: it.article_id,
      })))
    }
  }, [existing])

  // Beleginhalt-Entwurf laden (einmalig); ohne Entwurf gilt die Vorbelegung aus der Nutzung
  const draftApplied = useRef(false)
  useEffect(() => {
    if (!isDraft || draftLoading || draftApplied.current) return
    draftApplied.current = true
    if (!draft) { setKlauselnActive(true); return }
    const c = draft.content
    setContactId(c.contactId ?? '')
    setSubjectLine2(c.subjectLine2 ?? '')
    setServiceFrom(c.serviceFrom ?? '')
    setServiceTo(c.serviceTo ?? '')
    setNotes(c.notes ?? '')
    setKlauselnActive(c.klauselnActive ?? false)
    setSelectedKlauselIds(new Set(c.klauselIds ?? []))
    if (c.items?.length) setItems(c.items.map(it => newItem({ ...it })))
    setDraftSavedAt(draft.updated_at)
  }, [isDraft, draftLoading, draft])

  // Verknüpfte Klauseln aus DB laden (nur für bestehende Dokumente)
  useEffect(() => {
    if (docKlauselLoaded) {
      setSelectedKlauselIds(new Set(documentKlauseln.map(k => k.id)))
    }
  }, [docKlauselLoaded, documentKlauseln.length])

  // Angebote werden nie festgeschrieben (jederzeit änderbar); nur Rechnungen u. a. sind nach dem PDF gesperrt
  const isAngebotDoc = (existing?.document_type?.name ?? '').toLowerCase().includes('angebot')
  const isFinalized = (existing?.is_finalized ?? false) && !isAngebotDoc

  // Artikel aus Einheit(en) vorbelegen (einmalig, wenn Artikeldaten geladen sind)
  const hasAppliedInitialArticles = useRef(false)
  useEffect(() => {
    const initItems = prefill?.initial_items
    if (!initItems?.length || articles.length === 0 || isEdit || isDraft || hasAppliedInitialArticles.current) return
    hasAppliedInitialArticles.current = true
    const initialItems = initItems
      .map(({ article_id, quantity: itemQty, ...unitCtx }) => {
        const a = articles.find(x => x.id === article_id)
        if (!a) return null
        const gross = a.gross_price ?? (a.net_price != null ? netToGross(a.net_price, a.vat_rate) : 0)
        return newItem({
          description: substitutePlaceholders(a.name, { ...unitCtx, period: formatPeriodText(prefill?.service_from, prefill?.service_to) }),
          quantity: (itemQty ?? a.quantity).toString(),
          gross_unit_price: gross.toFixed(2),
          vat_rate: a.vat_rate.toString(),
          article_id: a.id,
        })
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
    if (initialItems.length > 0) {
      setItems(initialItems)
      // Klauseln der vorgewählten Artikel automatisch aktivieren
      const articleIds = initialItems.map(it => it.article_id).filter(Boolean) as string[]
      fetchKlauselIdsForArticles(articleIds).then(ids => {
        if (ids.length > 0) setSelectedKlauselIds(prev => new Set([...prev, ...ids]))
      }).catch(() => {/* silent – Klauseln sind optional */})
    }
  }, [articles])

  // Ersten Dokumenttyp vorwählen
  useEffect(() => {
    if (!isDraft && !docTypeId && docTypes.length > 0) setDocTypeId(docTypes[0].id)
  }, [docTypes])

  // Switch-Default je Belegtyp (nur neue Dokumente; bestehende laden gespeicherten Wert)
  useEffect(() => {
    if (isEdit || isDraft) return
    const type = docTypes.find(t => t.id === docTypeId)
    if (!type) return
    setKlauselnActive(type.name.toLowerCase().includes('angebot'))
  }, [docTypeId, docTypes])

  const selectedType = docTypes.find(t => t.id === docTypeId)

  // ─── Nutzungs-Verknüpfung ───────────────────────────────────────────────────
  const { data: linkedUsage } = usePropertyUsage(usageId)
  const { data: linkedGroupUsage } = useGroupUsage(groupUsageId)
  const { data: allUsages = [] } = usePropertyUsages()

  function usageLabel(u: (typeof allUsages)[0]): string {
    const unit = (u as any).unit?.name ?? 'Einheit'
    const contact = (u as any).contact
    const contactName = contact
      ? contact.is_company
        ? (contact.company_name ?? '')
        : [contact.first_name, contact.last_name].filter(Boolean).join(' ')
      : ''
    return contactName ? `${unit} – ${contactName}` : unit
  }

  const { data: allGroupUsages = [] } = useGroupUsages()

  function personName(c: any): string {
    if (!c) return ''
    return c.is_company ? (c.company_name ?? '') : [c.first_name, c.last_name].filter(Boolean).join(' ')
  }

  type UsageOption = { kind: 'usage' | 'group'; id: string; label: string; from: string | null; to: string | null }
  const usageOptions: UsageOption[] = [
    ...allGroupUsages.map((g: any): UsageOption => {
      const cn = personName(g.contact)
      const name = g.name ?? 'Event'
      return { kind: 'group', id: g.id, label: cn ? `${name} – ${cn}` : name, from: g.date_from, to: g.date_to }
    }),
    ...allUsages.map((u: any): UsageOption => ({
      kind: 'usage', id: u.id, label: usageLabel(u), from: u.date_from, to: u.date_to,
    })),
  ]
  const filteredUsages = usageSearch.trim()
    ? usageOptions.filter(o => o.label.toLowerCase().includes(usageSearch.toLowerCase()))
    : usageOptions

  /** Verknüpfung setzen/entfernen; bei abgeschlossenen Belegen sofort speichern (nur das Verknüpfungsfeld). */
  const applyUsageLink = async (kind: 'usage' | 'group' | null, linkId: string) => {
    const newUsageId = kind === 'usage' ? linkId : ''
    const newGroupId = kind === 'group' ? linkId : ''
    setUsageId(newUsageId)
    setGroupUsageId(newGroupId)
    setUsageSearch('')
    setUsageDropdownOpen(false)
    if (isFinalized && isEdit && id) {
      try {
        setError(null)
        await updateDoc.mutateAsync({
          id,
          usage_id: newUsageId || null,
          group_usage_id: newGroupId || null,
        } as any)
      } catch (err: any) {
        setError(err.message ?? 'Verknüpfung konnte nicht gespeichert werden')
      }
    }
  }

  // ─── Kontakt-Suche ──────────────────────────────────────────────────────────
  const filteredContacts = contacts.filter(c => {
    const name = c.is_company ? c.company_name ?? '' : [c.first_name, c.last_name].filter(Boolean).join(' ')
    return name.toLowerCase().includes(contactSearch.toLowerCase())
  })
  const selectedContact = contacts.find(c => c.id === contactId)
  const contactName = selectedContact
    ? selectedContact.is_company
      ? selectedContact.company_name ?? ''
      : [selectedContact.first_name, selectedContact.last_name].filter(Boolean).join(' ')
    : ''

  // ─── Positionen ─────────────────────────────────────────────────────────────
  const setItem = (key: string, field: keyof ItemDraft, value: string) => {
    setItems(prev => prev.map(it => it.key === key ? { ...it, [field]: value } : it))
  }

  // Lfd. Nr. geändert → Position sofort an die gewünschte Stelle verschieben, übrige rücken nach
  const moveItem = (key: string, newPos: number) => {
    setItems(prev => {
      const from = prev.findIndex(it => it.key === key)
      if (from === -1) return prev
      const to = Math.min(Math.max(newPos, 1), prev.length) - 1
      if (to === from) return prev
      const next = [...prev]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  const removeItem = (key: string) => {
    setItems(prev => prev.filter(it => it.key !== key))
  }

  const duplicateItem = (key: string) => {
    setItems(prev => {
      const idx = prev.findIndex(it => it.key === key)
      if (idx === -1) return prev
      const copy = { ...prev[idx], key: crypto.randomUUID() }
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]
    })
  }

  const applyArticle = (itemKey: string, articleId: string) => {
    const a = articles.find(x => x.id === articleId)
    if (!a) return
    const gross = a.gross_price ?? (a.net_price != null ? netToGross(a.net_price, a.vat_rate) : 0)
    const unit = (linkedUsage as any)?.unit
    const unitCtx = unit ? {
      unit_name: unit.name ?? undefined,
      unit_short_code: unit.short_code ?? undefined,
      unit_area_name: unit.area?.name ?? undefined,
      unit_location: unit.location ?? undefined,
    } : {}
    // Zeitraum: Leistungszeitraum des Belegs, sonst Zeitraum der verknüpften Nutzung / des Events
    const lg = linkedGroupUsage as any
    const lu = linkedUsage as any
    const period = serviceFrom
      ? formatPeriodText(serviceFrom, serviceTo)
      : lg?.date_from ? formatPeriodText(lg.date_from, lg.date_to)
      : formatPeriodText(lu?.date_from, lu?.date_to)
    setItems(prev => prev.map(it => it.key === itemKey ? {
      ...it,
      description: substitutePlaceholders(a.name, { ...unitCtx, period }),
      quantity: a.quantity.toString(),
      gross_unit_price: gross.toFixed(2),
      vat_rate: a.vat_rate.toString(),
      article_id: a.id,
    } : it))
    setShowArticlePicker(null)
    setArticleSearch('')
    // Klauseln des gewählten Artikels automatisch aktivieren
    fetchKlauselIdsForArticles([a.id]).then(ids => {
      if (ids.length > 0) setSelectedKlauselIds(prev => new Set([...prev, ...ids]))
    }).catch(() => {/* silent */})
  }

  // ─── Beleginhalt (Entwurf) ──────────────────────────────────────────────────
  // Zurück-Ziel eines Belegs: bei verknüpfter Nutzung / Event → deren Beleginhalt
  const docBackUrl = usageId
    ? `/properties/usages/${usageId}/beleginhalt`
    : groupUsageId
      ? `/properties/group-usages/${groupUsageId}/beleginhalt`
      : (prefill?.returnTo ?? '/documents')

  const draftBackUrl = prefill?.returnTo
    ?? (draftKind === 'group' ? `/properties/group-usages/${ownerId}/edit` : `/properties/usages/${ownerId}/edit`)

  const buildDraftContent = (): DraftContent => ({
    contactId,
    subjectLine2,
    serviceFrom,
    serviceTo,
    notes,
    klauselnActive,
    klauselIds: [...selectedKlauselIds],
    items: items
      .filter(it => it.description.trim() || it.gross_unit_price)
      .map(it => ({
        description: it.description,
        quantity: it.quantity,
        gross_unit_price: it.gross_unit_price,
        vat_rate: it.vat_rate,
        article_id: it.article_id,
      })),
  })

  const persistDraft = async () => {
    if (!draftKind || !ownerId) return
    await saveDraft.mutateAsync({ kind: draftKind, ownerId, content: buildDraftContent() })
    setDraftSavedAt(new Date().toISOString())
  }

  const handleSaveDraft = async () => {
    setSaving(true); setError(null)
    try { await persistDraft() }
    catch (err: any) { setError(err.message ?? 'Fehler beim Speichern') }
    finally { setSaving(false) }
  }

  // Beleg (Angebot / Rechnung) aus dem Beleginhalt erzeugen; der Beleginhalt bleibt bestehen
  const handleCreateFromDraft = async (typeKeyword: 'angebot' | 'rechnung') => {
    const type = docTypes.find(t => t.name.toLowerCase().includes(typeKeyword))
    if (!type) { setError(`Belegtyp "${typeKeyword === 'angebot' ? 'Angebot' : 'Rechnung'}" nicht gefunden – bitte im Setup anlegen.`); return }
    if (!items.some(it => it.description.trim())) { setError('Bitte mindestens eine Position erfassen.'); return }
    setSaving(true); setError(null)
    try {
      await persistDraft()
      const docId = await createDoc.mutateAsync({
        document_type_id: type.id,
        prefix: type.prefix ?? 'X',
        contact_id: contactId || null,
        usage_id: usageId || null,
        group_usage_id: groupUsageId || null,
        subject_line2: subjectLine2 || null,
        service_from: serviceFrom || null,
        service_to: serviceTo || null,
        notes: notes || null,
        klauseln_active: klauselnActive,
      })
      for (const klauselId of selectedKlauselIds) {
        await addDocKlausel.mutateAsync({ documentId: docId!, klauselId })
      }
      await saveItems.mutateAsync({
        documentId: docId!,
        items: items
          .filter(it => it.description.trim())
          .map((it, i) => ({
            document_id: docId!,
            position: i + 1,
            description: it.description.trim(),
            quantity: parseFloat(it.quantity) || 1,
            gross_unit_price: parseFloat(it.gross_unit_price) || 0,
            vat_rate: parseFloat(it.vat_rate) || 0,
            article_id: it.article_id,
          })),
      })
      navigate(`/documents/${docId}/edit`, { state: { returnTo: draftBackUrl } })
    } catch (err: any) {
      setError(err.message ?? 'Fehler beim Erstellen des Belegs')
    } finally {
      setSaving(false)
    }
  }

  // Beleginhalt: Artikel der Einheit(en) der Nutzung / des Events als Positionen übernehmen
  const applyItemsFromUsages = () => {
    setItemsInfo(null)
    const lg = linkedGroupUsage as any
    const lu = linkedUsage as any
    const sources: Array<{ unit: any; persons: number; from?: string | null; to?: string | null }> = []
    if (draftKind === 'group' && lg) {
      for (const u of lg.usages ?? []) {
        sources.push({
          unit: u.unit,
          persons: (u.adults_count ?? 0) + (u.children_count ?? 0) + (u.extra_beds_count ?? 0),
          from: u.date_from ?? lg.date_from,
          to: u.date_to ?? lg.date_to,
        })
      }
    } else if (lu) {
      sources.push({ unit: lu.unit, persons: (lu.adults_count ?? 0) + (lu.children_count ?? 0), from: lu.date_from, to: lu.date_to })
    }
    if (sources.length === 0) { setItemsInfo('Die Nutzungsdaten sind noch nicht geladen.'); return }

    const period = serviceFrom
      ? formatPeriodText(serviceFrom, serviceTo)
      : draftKind === 'group' ? formatPeriodText(lg?.date_from, lg?.date_to) : formatPeriodText(lu?.date_from, lu?.date_to)

    const newItems: ItemDraft[] = []
    const articleIds: string[] = []
    for (const src of sources) {
      const unit = src.unit
      const a = unit?.article_id ? articles.find(x => x.id === unit.article_id) : undefined
      if (!a) continue
      const d1 = src.from ? new Date(src.from) : null
      const d2 = src.to ? new Date(src.to) : null
      const nights = d1 && d2 ? Math.max(1, Math.round((d2.getTime() - d1.getTime()) / 86400000)) : 1
      const quantity = src.persons > 0 ? nights * src.persons : nights
      const gross = a.gross_price ?? (a.net_price != null ? netToGross(a.net_price, a.vat_rate) : 0)
      newItems.push(newItem({
        description: substitutePlaceholders(a.name, {
          unit_name: unit.name ?? undefined,
          unit_short_code: unit.short_code ?? undefined,
          unit_area_name: unit.area?.name ?? undefined,
          unit_location: unit.location ?? undefined,
          period,
        }),
        quantity: quantity.toString(),
        gross_unit_price: gross.toFixed(2),
        vat_rate: a.vat_rate.toString(),
        article_id: a.id,
      }))
      articleIds.push(a.id)
    }
    if (newItems.length === 0) {
      setItemsInfo('Den Einheiten der Nutzung ist kein Artikel zugeordnet.')
      return
    }
    // Identische Positionen nicht doppelt anlegen; leere Platzhalter-Zeilen ersetzen
    const existingItems = items.filter(it => it.description.trim() || it.gross_unit_price)
    const fresh = newItems.filter(n => !existingItems.some(e => e.description === n.description && e.article_id === n.article_id))
    if (fresh.length === 0) { setItemsInfo('Alle Positionen aus den Nutzungen sind bereits vorhanden.'); return }
    setItems([...existingItems, ...fresh])
    fetchKlauselIdsForArticles(articleIds).then(ids => {
      if (ids.length > 0) setSelectedKlauselIds(prev => new Set([...prev, ...ids]))
    }).catch(() => {/* silent – Klauseln sind optional */})
  }

  const handleDelete = async () => {
    if (!id) return
    if (!confirm('Beleg wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.')) return
    await deleteDoc.mutateAsync(id)
    navigate(docBackUrl)
  }

  // ─── Summen ─────────────────────────────────────────────────────────────────
  const parsedItems = items
    .filter(it => it.description && it.gross_unit_price)
    .map(it => ({
      quantity: parseFloat(it.quantity) || 1,
      gross_unit_price: parseFloat(it.gross_unit_price) || 0,
      vat_rate: parseFloat(it.vat_rate) || 0,
    }))

  const vatSummary = calcVatSummary(parsedItems)
  const totalGross = vatSummary.reduce((s, r) => s + r.grossTotal, 0)
  const totalNet = vatSummary.reduce((s, r) => s + r.netTotal, 0)
  const totalVat = vatSummary.reduce((s, r) => s + r.vatAmount, 0)

  // ─── Klausel Toggle ─────────────────────────────────────────────────────────
  const handleToggleKlausel = async (klauselId: string) => {
    if (isFinalized) return
    const isSelected = selectedKlauselIds.has(klauselId)
    if (isEdit && id) {
      // Bestehende Dokumente: sofort in DB synchronisieren
      if (isSelected) {
        await removeDocKlausel.mutateAsync({ documentId: id, klauselId })
      } else {
        await addDocKlausel.mutateAsync({ documentId: id, klauselId })
      }
    }
    setSelectedKlauselIds(prev => {
      const next = new Set(prev)
      if (isSelected) next.delete(klauselId)
      else next.add(klauselId)
      return next
    })
  }

  // ─── Speichern ──────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!docTypeId) { setError('Belegtyp auswählen'); return }
    setSaving(true); setError(null)
    try {
      let docId = id
      if (!isEdit) {
        docId = await createDoc.mutateAsync({
          document_type_id: docTypeId,
          prefix: selectedType?.prefix ?? 'X',
          contact_id: contactId || null,
          usage_id: usageId || null,
          group_usage_id: groupUsageId || null,
          subject_line2: subjectLine2 || null,
          service_from: serviceFrom || null,
          service_to: serviceTo || null,
          notes: notes || null,
          klauseln_active: klauselnActive,
        })
        // Klausel-Verknüpfungen für neues Dokument anlegen
        for (const klauselId of selectedKlauselIds) {
          await addDocKlausel.mutateAsync({ documentId: docId!, klauselId })
        }
      } else {
        await updateDoc.mutateAsync({
          id: id!,
          contact_id: contactId || null,
          usage_id: usageId || null,
          group_usage_id: groupUsageId || null,
          subject_line2: subjectLine2 || null,
          service_from: serviceFrom || null,
          service_to: serviceTo || null,
          notes: notes || null,
          klauseln_active: klauselnActive,
        })
      }

      await saveItems.mutateAsync({
        documentId: docId!,
        items: items
          .filter(it => it.description.trim())
          .map((it, i) => ({
            document_id: docId!,
            position: i + 1,
            description: it.description.trim(),
            quantity: parseFloat(it.quantity) || 1,
            gross_unit_price: parseFloat(it.gross_unit_price) || 0,
            vat_rate: parseFloat(it.vat_rate) || 0,
            article_id: it.article_id,
          })),
      })

      if (!isEdit) {
        navigate(`/documents/${docId}/edit`)
      }
    } catch (err: any) {
      setError(err.message ?? 'Fehler beim Speichern')
    } finally {
      setSaving(false)
    }
  }

  // ─── PDF erstellen ──────────────────────────────────────────────────────────
  const handleCreatePdf = async () => {
    if (!id) return
    // Noch offene Änderungen zuerst speichern, damit sie im PDF landen
    if (!isFinalized) await handleSave()
    setCreatingPdf(true); setPdfError(null)

    // Beleg direkt aus der DB laden (nicht auf React Query Cache angewiesen)
    const { data: freshDoc, error: fetchErr } = await supabase
      .from('documents')
      .select(`*, document_type:document_types(*), contact:contacts(id, first_name, last_name, company_name, is_company, salutation_id, contact_addresses(street, street_number, postal_code, city, country, is_primary), contact_communications(comm_type, value, label, is_primary))`)
      .eq('id', id)
      .single()
    if (fetchErr || !freshDoc) {
      setPdfError('Beleg konnte nicht geladen werden: ' + (fetchErr?.message ?? 'unbekannt'))
      setCreatingPdf(false)
      return
    }
    const { data: freshItems } = await supabase
      .from('document_items')
      .select('*')
      .eq('document_id', id)
      .order('position')

    const pdfItems = (freshItems && freshItems.length > 0)
      ? freshItems
      : items
          .filter(it => it.description.trim() && it.gross_unit_price)
          .map((it, i) => ({
            id: it.key,
            document_id: id,
            position: i + 1,
            description: it.description.trim(),
            quantity: parseFloat(it.quantity) || 1,
            gross_unit_price: parseFloat(it.gross_unit_price) || 0,
            vat_rate: parseFloat(it.vat_rate) || 0,
            article_id: it.article_id,
          }))

    if (pdfItems.length === 0) {
      setPdfError('Keine Positionen vorhanden. Bitte zuerst speichern.')
      setCreatingPdf(false)
      return
    }
    if (!(freshDoc as any).document_type) {
      setPdfError('Belegtyp nicht geladen.')
      setCreatingPdf(false)
      return
    }

    // existing für den Rest der Funktion überschreiben
    const effectiveDoc = { ...freshDoc, items: pdfItems } as any

    try {
      // ── Firmendaten aus Settings ──
      const firma = {
        name:              appSettings?.firma_name        ?? 'natureandfriends am Üdersee GmbH',
        ustid:             appSettings?.firma_ustid        ?? undefined,
        bankname:          appSettings?.firma_bankname    ?? 'Deutsche Bank AG',
        iban:              appSettings?.firma_iban        ?? 'DE42100700240627944200',
        bic:               appSettings?.firma_bic         ?? undefined,
        geschaeftsfuehrer: 'Oliver Reetz',
      }

      // ── 1. Dateiname bestimmen ──
      const fileName = `${effectiveDoc.document_number}.pdf`

      // ── 2. Upload-Verzeichnis ermitteln ──
      const typeFolderKey = effectiveDoc.document_type.name === 'Rechnung'
        ? 'documents_folder_rechnung'
        : 'documents_folder_angebot'
      const typeFolder = appSettings?.[typeFolderKey] ?? null

      // ── 3. PDF via generate-invoice-docx erzeugen & hochladen ──
      const { data: { session } } = await supabase.auth.getSession()

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-invoice-docx`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token}`,
          },
          body: JSON.stringify({
            document: effectiveDoc,
            items: pdfItems,
            firma,
            fileName,
            // Zielverzeichnis: Nutzungs-Ordner hat Vorrang
            folderUrl:  (usageId && linkedUsage?.link_url) ? linkedUsage.link_url : null,
            folderPath: (usageId && linkedUsage?.link_url) ? null : typeFolder,
            // {{KLAUSELN}}: aktive Klauseln als Array mit bezeichnung + inhalt
            klauselnActive,
            klauseln: allKlauseln
              .filter(k => selectedKlauselIds.has(k.id))
              .map(k => ({ bezeichnung: k.bezeichnung, inhalt: k.inhalt })),
          }),
        }
      )
      const json = await res.json()
      if (!json.success) throw new Error(json.error ?? 'Fehler beim PDF-Erstellen')

      // ── 4. Dokument als finalisiert markieren ──
      await updateDoc.mutateAsync({
        id,
        is_finalized: !(freshDoc as any).document_type?.name?.toLowerCase().includes('angebot'),
        pdf_path: json.webUrl ?? json.downloadUrl ?? null,
        pdf_created_at: new Date().toISOString(),
      })

      // ── 5. Direktdownload aus base64 ──
      if (json.pdfBase64) {
        const pdfBin = atob(json.pdfBase64)
        const pdfBytes = new Uint8Array(pdfBin.length)
        for (let i = 0; i < pdfBin.length; i++) pdfBytes[i] = pdfBin.charCodeAt(i)
        const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' })
        const url = URL.createObjectURL(pdfBlob)
        const a   = document.createElement('a')
        a.href     = url
        a.download = fileName
        a.click()
        URL.revokeObjectURL(url)
      }

    } catch (err: any) {
      setPdfError(err.message ?? 'Unbekannter Fehler')
    } finally {
      setCreatingPdf(false)
    }
  }

  const handleDuplicate = async () => {
    if (!id) return
    const newId = await duplicateDoc.mutateAsync(id)
    navigate(`/documents/${newId}/edit`)
  }

  if ((isLoading && isEdit) || (isDraft && draftLoading)) return <div className="p-6 text-gray-500">Wird geladen…</div>

  // ─── Erste Betreff-Zeile (automatisch) ──────────────────────────────────────
  const docNumber = existing?.document_number ?? (selectedType ? `${selectedType.prefix}-…` : '…')
  const subjectLine1 = `${selectedType?.name ?? 'Beleg'} ${docNumber}${
    serviceFrom ? ` für Leistungszeitraum ${fmtDate(serviceFrom)}${serviceTo ? `–${fmtDate(serviceTo)}` : ''}` : ''
  }`

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate(isDraft ? draftBackUrl : docBackUrl)}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">
              {isDraft ? 'Beleginhalt' : isEdit ? (existing?.document_number ?? 'Beleg') : 'Neuer Beleg'}
            </h1>
            {isFinalized && (
              <Badge className="bg-gray-100 text-gray-600 border border-gray-200 gap-1">
                <Lock className="h-3 w-3" /> Abgeschlossen
              </Badge>
            )}
          </div>
          {existing?.document_type?.name && (
            <p className="text-sm text-gray-500">{existing.document_type.name}</p>
          )}
          {isDraft && (
            <p className="text-sm text-gray-500">
              {draftKind === 'group'
                ? ((linkedGroupUsage as any)?.name ?? 'Gastro Event')
                : (linkedUsage ? usageLabel(linkedUsage as any) : 'Einzelnutzung')}
              {draftSavedAt && <span className="text-gray-400"> · gespeichert {new Date(draftSavedAt).toLocaleString('de-DE')}</span>}
            </p>
          )}
        </div>
        <div className="flex gap-2 flex-wrap justify-end">
          {isDraft && canWriteDraft && (
            <>
              <Button variant="outline" onClick={handleSaveDraft} disabled={saving} className="gap-2">
                <Save className="h-4 w-4" />
                {saving ? 'Wird gespeichert…' : 'Speichern'}
              </Button>
              <Button onClick={() => handleCreateFromDraft('angebot')} disabled={saving} className="gap-2">
                <FileText className="h-4 w-4" /> Angebot erstellen
              </Button>
              <Button onClick={() => handleCreateFromDraft('rechnung')} disabled={saving} className="gap-2 bg-green-600 hover:bg-green-700">
                <FileText className="h-4 w-4" /> Rechnung erstellen
              </Button>
            </>
          )}
          {isEdit && isSuperAdmin && (
            <Button
              variant="outline"
              className="gap-2 border-red-200 text-red-600 hover:bg-red-50"
              onClick={handleDelete}
              disabled={deleteDoc.isPending}
            >
              <Trash2 className="h-4 w-4" />
              {deleteDoc.isPending ? 'Wird gelöscht…' : 'Löschen'}
            </Button>
          )}
          {isFinalized && (
            <Button variant="outline" className="gap-2" onClick={handleDuplicate}>
              <Copy className="h-4 w-4" /> Duplizieren
            </Button>
          )}
          {isEdit && (
            <Button
              variant="outline"
              className="gap-2 border-green-300 text-green-700 hover:bg-green-50"
              onClick={handleCreatePdf}
              disabled={creatingPdf}
            >
              {creatingPdf
                ? <><Loader2 className="h-4 w-4 animate-spin" /> PDF wird erstellt…</>
                : isFinalized || (isAngebotDoc && existing?.pdf_path)
                  ? <><FileText className="h-4 w-4" /> PDF neu erstellen</>
                  : isAngebotDoc
                    ? <><FileText className="h-4 w-4" /> PDF erstellen</>
                    : <><FileText className="h-4 w-4" /> PDF erstellen & abschließen</>}
            </Button>
          )}
          {!isFinalized && !isDraft && (
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              <Save className="h-4 w-4" />
              {saving ? 'Wird gespeichert…' : isEdit ? 'Beleg Ändern' : 'Beleg Erstellen'}
            </Button>
          )}
        </div>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-sm">{error}</div>}
      {itemsInfo && <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-md text-sm">{itemsInfo}</div>}
      {pdfError && <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-md text-sm">{pdfError}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Linke Spalte */}
        <div className="lg:col-span-2 space-y-4">

          {/* Belegtyp – nur bei neuem Beleg */}
          {!isEdit && !isDraft && (
            <Card>
              <CardHeader><CardTitle className="text-base">Belegtyp</CardTitle></CardHeader>
              <CardContent>
                {docTypes.length === 0 ? (
                  <p className="text-sm text-gray-400">Keine Belegtypen vorhanden – bitte zuerst im Setup anlegen.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {docTypes.map(t => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDocTypeId(t.id)}
                        className={`px-5 py-2 rounded-lg border-2 font-medium text-sm transition-colors ${
                          docTypeId === t.id
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : 'border-gray-200 text-gray-600 hover:border-blue-200'
                        }`}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Betreff */}
          <Card>
            <CardHeader><CardTitle className="text-base">Betreff</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label className="text-xs text-gray-400">Zeile 1 (automatisch)</Label>
                <div className="mt-1 px-3 py-2 rounded-md bg-gray-50 border border-gray-200 text-sm text-gray-600 font-mono">
                  {subjectLine1}
                </div>
              </div>
              <div>
                <Label>Leistungszeitraum</Label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <Input type="date" value={serviceFrom} disabled={isFinalized}
                    onChange={e => setServiceFrom(e.target.value)} placeholder="Von" />
                  <Input type="date" value={serviceTo} disabled={isFinalized}
                    onChange={e => setServiceTo(e.target.value)} placeholder="Bis" />
                </div>
              </div>
              <div>
                <Label>Zeile 2 (frei)</Label>
                <textarea
                  className="mt-1 w-full min-h-16 p-3 rounded-md border border-input bg-background text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  value={subjectLine2}
                  onChange={e => setSubjectLine2(e.target.value)}
                  disabled={isFinalized}
                  placeholder="z.B. Einheit XY, Hochzeit Müller …"
                />
              </div>
            </CardContent>
          </Card>

          {/* Belegpositionen */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                Positionen
                {!isFinalized && (
                  <div className="flex items-center gap-2">
                    {isDraft && (
                      <Button size="sm" variant="outline" className="gap-1 h-7 text-xs"
                        onClick={applyItemsFromUsages}>
                        <Package className="h-3.5 w-3.5" /> Positionen aus Nutzung(en) übernehmen
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="gap-1 h-7 text-xs"
                      onClick={() => setItems(p => [...p, newItem()])}>
                      <Plus className="h-3.5 w-3.5" /> Position
                    </Button>
                  </div>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 p-3">
              {items.map((item, idx) => (
                <div key={item.key} className="relative">
                  <div className={`rounded-md px-2 py-2 space-y-1.5 border border-gray-600 ${isFinalized ? 'bg-gray-50' : 'bg-white hover:border-gray-900'}`}>

                    {/* Zeile 1: Nr. + Bezeichnung (auto-resize Textarea) */}
                    <div className="flex gap-2 items-start">
                      <div className="flex-1 space-y-1">
                        <AutoGrowTextarea
                          value={item.description}
                          disabled={isFinalized}
                          onChange={v => setItem(item.key, 'description', v)}
                        />
                        {!isFinalized && (
                          <button
                            type="button"
                            onClick={() => { setShowArticlePicker(item.key); setArticleSearch('') }}
                            className="text-xs text-blue-500 hover:text-blue-700 flex items-center gap-1"
                          >
                            <Package className="h-3 w-3" /> Artikel wählen
                          </button>
                        )}
                        {/* Artikel-Picker Dropdown */}
                        {showArticlePicker === item.key && (
                          <div className="absolute left-2 z-20 mt-1 w-80 bg-white border rounded-md shadow-lg">
                            <div className="p-2 border-b">
                              <Input
                                autoFocus
                                placeholder="Artikel suchen…"
                                value={articleSearch}
                                onChange={e => setArticleSearch(e.target.value)}
                                className="text-sm h-8"
                              />
                            </div>
                            <div className="max-h-48 overflow-y-auto">
                              {articles
                                .filter(a => a.name.toLowerCase().includes(articleSearch.toLowerCase()))
                                .map(a => (
                                  <button
                                    key={a.id}
                                    type="button"
                                    onClick={() => applyArticle(item.key, a.id)}
                                    className="w-full text-left px-3 py-2 hover:bg-blue-50 text-sm border-b last:border-0"
                                  >
                                    <span className="font-medium">{a.name}</span>
                                    {a.gross_price != null && (
                                      <span className="ml-2 text-gray-400 text-xs">{a.gross_price.toFixed(2)} € brutto</span>
                                    )}
                                  </button>
                                ))}
                            </div>
                            <div className="p-2 border-t">
                              <Button size="sm" variant="ghost" className="w-full text-xs h-7"
                                onClick={() => setShowArticlePicker(null)}>
                                Schließen
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Zeile 2: Lfd. Nr. · Menge · EP · MwSt · Aktionen */}
                    <div className="flex gap-2 items-end">
                      <div className="flex gap-2 items-end flex-1">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-gray-400 leading-none">Lfd. Nr.</span>
                          <LfdNrInput
                            pos={idx + 1}
                            total={items.length}
                            disabled={isFinalized}
                            onMove={n => moveItem(item.key, n)}
                          />
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-gray-400 leading-none">Menge</span>
                          <Input
                            value={item.quantity}
                            disabled={isFinalized}
                            onChange={e => setItem(item.key, 'quantity', e.target.value)}
                            type="number" min="0.001" step="0.001"
                            className="text-right text-sm w-20"
                          />
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-gray-400 leading-none">Brutto-EP</span>
                          <Input
                            value={item.gross_unit_price}
                            disabled={isFinalized}
                            onChange={e => setItem(item.key, 'gross_unit_price', e.target.value)}
                            type="number" min="0" step="0.01"
                            className="text-right text-sm w-28"
                            placeholder="0,00"
                          />
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs text-gray-400 leading-none">MwSt.</span>
                          <div className="relative">
                            <Input
                              value={item.vat_rate}
                              disabled={isFinalized}
                              onChange={e => setItem(item.key, 'vat_rate', e.target.value)}
                              type="number" min="0" max="100" step="0.01"
                              className="text-right text-sm pr-6 w-20"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">%</span>
                          </div>
                        </div>
                        {item.gross_unit_price && (
                          <span className="text-xs text-gray-400 pb-2">
                            = {fmtEur((parseFloat(item.quantity) || 1) * (parseFloat(item.gross_unit_price) || 0))}
                          </span>
                        )}
                      </div>
                      <div className="flex gap-1 items-center pb-0.5">
                        <button type="button" onClick={() => duplicateItem(item.key)}
                          title="Position duplizieren"
                          className="text-gray-300 hover:text-blue-500">
                          <Copy className="h-4 w-4" />
                        </button>
                        {!isFinalized && (
                          <button type="button" onClick={() => removeItem(item.key)}
                            className="text-red-300 hover:text-red-500">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                  </div>
                </div>
              ))}

              {/* MwSt-Aufschlüsselung + Summen */}
              {parsedItems.length > 0 && (
                <div className="border-t pt-3 mt-2 space-y-1">
                  {vatSummary.map(row => (
                    <div key={row.vatRate} className="flex justify-between text-sm text-gray-600 px-2">
                      <span>Netto ({row.vatRate} % MwSt.)</span>
                      <span className="tabular-nums">{fmtEur(row.netTotal)}</span>
                      <span className="text-gray-400">MwSt. {fmtEur(row.vatAmount)}</span>
                      <span className="font-medium">Brutto {fmtEur(row.grossTotal)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-sm font-bold text-gray-900 border-t pt-2 px-2">
                    <span>Gesamt Netto</span>
                    <span className="tabular-nums">{fmtEur(totalNet)}</span>
                    <span>MwSt. {fmtEur(totalVat)}</span>
                    <span className="text-blue-700 text-base">Brutto {fmtEur(totalGross)}</span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Klauseln */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <ScrollText className="h-4 w-4 text-indigo-500" />
                  <a
                    href="/documents/klauseln"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-indigo-600 hover:underline"
                  >
                    Klauseln
                  </a>
                </CardTitle>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">{klauselnActive ? 'ON' : 'OFF'}</span>
                  <Switch
                    checked={klauselnActive}
                    onCheckedChange={val => {
                      setKlauselnActive(val)
                      if (isEdit && existing) updateDoc.mutate({ id: existing.id, klauseln_active: val })
                    }}
                    disabled={isFinalized}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {allKlauseln.length === 0 ? (
                <p className="text-sm text-gray-400">
                  Noch keine Klauseln angelegt.{' '}
                  <a href="/documents/klauseln/new" className="text-blue-600 hover:underline">
                    Klausel erstellen →
                  </a>
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {allKlauseln.map(k => {
                    const active = selectedKlauselIds.has(k.id)
                    return (
                      <button
                        key={k.id}
                        type="button"
                        disabled={isFinalized}
                        onClick={() => handleToggleKlausel(k.id)}
                        title={k.inhalt}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border transition-colors
                          ${active
                            ? 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
                            : 'bg-white border-gray-300 text-gray-600 hover:border-indigo-400 hover:text-indigo-700'
                          } disabled:opacity-50 disabled:cursor-not-allowed`}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                        {k.bezeichnung}
                      </button>
                    )
                  })}
                </div>
              )}
              {allKlauseln.length > 0 && (
                <p className="text-xs text-gray-400 mt-3">
                  Platzhalter <code className="bg-gray-100 px-1 rounded">{'{{KLAUSELN}}'}</code> wird
                  {klauselnActive && selectedKlauselIds.size > 0
                    ? ` mit ${selectedKlauselIds.size} Klausel(n) gefüllt (Switch ON).`
                    : ' nicht gefüllt (Switch OFF oder keine Klausel aktiv).'}
                </p>
              )}
            </CardContent>
          </Card>

        </div>

        {/* Rechte Spalte */}
        <div className="flex flex-col gap-4">

          {/* Erstellt/Geändert Meta */}
          {isEdit && existing && ((existing as any).created_by_name || (existing as any).updated_by_name) && (
            <Card className="border-gray-100 bg-gray-50">
              <CardContent className="py-3 px-4">
                <div className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1.5">Erstellt / Geändert</div>
                <div className="space-y-1">
                  {(existing as any).created_by_name && (
                    <div className="text-xs text-gray-500">
                      erstellt von <span className="text-gray-700 font-medium">{(existing as any).created_by_name}</span>
                    </div>
                  )}
                  {(existing as any).updated_by_name && (
                    <div className="text-xs text-gray-500">
                      zuletzt geändert von <span className="text-gray-700 font-medium">{(existing as any).updated_by_name}</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Empfänger */}
          <Card>
            <CardHeader><CardTitle className="text-base">Empfänger</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {contactId && selectedContact ? (
                <div className="p-3 bg-blue-50 rounded-md text-sm space-y-0.5">
                  <div className="font-semibold text-gray-900">{contactName}</div>
                  {selectedContact.address_street && <div className="text-gray-600">{selectedContact.address_street}</div>}
                  {(selectedContact.address_zip || selectedContact.address_city) && (
                    <div className="text-gray-600">{[selectedContact.address_zip, selectedContact.address_city].filter(Boolean).join(' ')}</div>
                  )}
                  {!isFinalized && (
                    <button className="text-xs text-blue-600 hover:underline mt-1" onClick={() => setContactId('')}>
                      Ändern
                    </button>
                  )}
                </div>
              ) : !isFinalized ? (
                <>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      className="pl-10"
                      placeholder="Kontakt suchen…"
                      value={contactSearch}
                      onChange={e => setContactSearch(e.target.value)}
                    />
                  </div>
                  {contactSearch && (
                    <div className="border rounded-md bg-white shadow-sm max-h-48 overflow-y-auto">
                      {filteredContacts.slice(0, 15).map(c => (
                        <button key={c.id}
                          onClick={() => { setContactId(c.id); setContactSearch('') }}
                          className="w-full text-left px-3 py-2 hover:bg-blue-50 text-sm border-b last:border-0">
                          {c.is_company ? c.company_name : [c.first_name, c.last_name].filter(Boolean).join(' ')}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-sm text-gray-400">Kein Empfänger</div>
              )}
            </CardContent>
          </Card>

          {/* Bereits erstellte Belege (nur im Beleginhalt) */}
          {isDraft && (
            <Card>
              <CardHeader><CardTitle className="text-base">Erstellte Belege</CardTitle></CardHeader>
              <CardContent>
                {draftDocs.length === 0 ? (
                  <div className="text-sm text-gray-400">Noch kein Beleg erstellt</div>
                ) : (
                  <ul className="space-y-1">
                    {draftDocs.map((doc: any) => (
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
                )}
              </CardContent>
            </Card>
          )}

          {/* Nutzungsverknüpfung */}
          {!isDraft && <Card>
            <CardHeader><CardTitle className="text-base">Nutzung (optional)</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {groupUsageId && linkedGroupUsage ? (
                <div className="p-3 bg-purple-50 rounded-md text-sm space-y-1">
                  <div className="text-xs text-purple-500 font-medium uppercase tracking-wide">Gastro Event</div>
                  <button
                    className="font-medium text-gray-800 hover:text-purple-700 hover:underline text-left w-full"
                    onClick={() => window.open(`/properties/group-usages/${groupUsageId}/edit`, '_blank')}
                    title="In neuem Tab öffnen"
                  >
                    {(linkedGroupUsage as any).name ?? 'Event'} ↗
                  </button>
                  <div className="text-gray-500 text-xs">
                    {fmtDate((linkedGroupUsage as any).date_from)} – {fmtDate((linkedGroupUsage as any).date_to)}
                  </div>
                  {!isFinalized && (
                    <button className="text-xs text-purple-600 hover:underline" onClick={() => applyUsageLink(null, '')}>
                      Verknüpfung entfernen
                    </button>
                  )}
                </div>
              ) : usageId && linkedUsage ? (
                <div className="p-3 bg-gray-50 rounded-md text-sm space-y-1">
                  <button
                    className="font-medium text-gray-800 hover:text-blue-700 hover:underline text-left w-full"
                    onClick={() => window.open(`/properties/usages/${usageId}/edit`, '_blank')}
                    title="In neuem Tab öffnen"
                  >
                    {usageLabel(linkedUsage as any)} ↗
                  </button>
                  <div className="text-gray-500 text-xs">
                    {fmtDate(linkedUsage.date_from)} – {fmtDate(linkedUsage.date_to)}
                  </div>
                  {(linkedUsage as any).link_url ? (
                    <div className="text-xs text-green-600">✓ Verzeichnis vorhanden</div>
                  ) : (
                    <div className="text-xs text-amber-600">⚠ Kein Verzeichnis – PDF-Erstellung gesperrt</div>
                  )}
                  {!isFinalized && (
                    <button className="text-xs text-blue-600 hover:underline" onClick={() => applyUsageLink(null, '')}>
                      Verknüpfung entfernen
                    </button>
                  )}
                </div>
              ) : (
                <div className="relative">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                    <Input
                      placeholder="Einzelnutzung oder Gastro Event suchen…"
                      value={usageSearch}
                      onChange={e => { setUsageSearch(e.target.value); setUsageDropdownOpen(true) }}
                      onFocus={() => setUsageDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setUsageDropdownOpen(false), 150)}
                      className="pl-8 text-sm"
                    />
                  </div>
                  {usageDropdownOpen && filteredUsages.length > 0 && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-md shadow-lg max-h-56 overflow-y-auto">
                      {filteredUsages.map(o => (
                        <button
                          key={`${o.kind}-${o.id}`}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 border-b border-gray-100 last:border-0"
                          onMouseDown={() => applyUsageLink(o.kind, o.id)}
                        >
                          <div className="flex items-center gap-2">
                            {o.kind === 'group' && (
                              <span className="text-[10px] font-medium uppercase tracking-wide bg-purple-100 text-purple-700 rounded px-1.5 py-0.5 shrink-0">
                                Gastro Event
                              </span>
                            )}
                            <span className="font-medium text-gray-800">{o.label}</span>
                          </div>
                          <div className="text-xs text-gray-400">
                            {fmtDate(o.from)} – {fmtDate(o.to)}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {usageDropdownOpen && usageSearch.trim() && filteredUsages.length === 0 && (
                    <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-md shadow-sm px-3 py-2 text-sm text-gray-400">
                      Keine Nutzung gefunden
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>}

          {/* Notizen – füllt verbleibende Höhe */}
          <Card className="flex flex-col flex-1">
            <CardHeader><CardTitle className="text-base">Interne Notizen</CardTitle></CardHeader>
            <CardContent className="flex flex-col flex-1 pb-4">
              <textarea
                className="flex-1 w-full min-h-24 p-3 rounded-md border border-input bg-background text-sm resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                disabled={isFinalized}
                placeholder="Interne Bemerkungen (nicht auf dem Beleg)"
              />
            </CardContent>
          </Card>

          {/* PDF-Status */}
          {existing?.pdf_path && (
            <Card className="border-green-200 bg-green-50">
              <CardContent className="pt-4 pb-3 space-y-1">
                <div className="flex items-center gap-2 text-green-700 font-medium text-sm">
                  <FileText className="h-4 w-4" /> PDF erstellt
                </div>
                <div className="text-xs text-green-600">
                  {existing.pdf_created_at ? new Date(existing.pdf_created_at).toLocaleString('de-DE') : ''}
                </div>
                <a href={existing.pdf_path} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:underline">
                  PDF öffnen →
                </a>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
