import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  usePropertyUsages, usePropertyUnits, useGroupUsages,
  useDeletePropertyUsage, useDeleteGroupUsage,
  useLastAngebotDates,
} from '@/modules/properties/hooks/useProperties'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Plus, Pencil, Trash2, Search, CalendarDays, Users, Infinity, UsersRound, Bed, Calendar, CheckCircle2, UserCog, User, Eye } from 'lucide-react'
import { useIsSaunameister, useMyProfile, useMyContact } from '@/hooks/usePermissions'
import { usePersistedState } from '@/hooks/usePersistedState'
import { SAUNA_UNIT_NAME } from '@/lib/constants'

// ─── Kompakter Angebot-Status-Badge (für erste Zeile) ────────────────────────
function AngebotBadge({ lastAngebotDate, isFirmlyBooked }: {
  lastAngebotDate: string | null
  isFirmlyBooked: boolean
}) {
  const VALIDITY_DAYS = 14
  const dateStr = lastAngebotDate
    ? new Date(lastAngebotDate).toLocaleDateString('de-DE')
    : null

  if (isFirmlyBooked) {
    return (
      <span className="flex items-center gap-1 text-xs text-green-700 bg-green-100 px-2 py-0.5 rounded-full whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3" />
        fest gebucht
      </span>
    )
  }

  if (!lastAngebotDate) {
    return (
      <span className="flex items-center gap-1 text-xs text-red-600 bg-red-100 px-2 py-0.5 rounded-full whitespace-nowrap">
        <Calendar className="h-3 w-3" />
        Kein Angebot
      </span>
    )
  }

  const daysAgo = Math.floor((Date.now() - new Date(lastAngebotDate).getTime()) / 86400000)
  const isValid = daysAgo < VALIDITY_DAYS
  const daysLeft = VALIDITY_DAYS - daysAgo

  if (!isValid) {
    return (
      <span className="flex items-center gap-1 text-xs text-red-600 bg-red-100 px-2 py-0.5 rounded-full whitespace-nowrap">
        <Calendar className="h-3 w-3" />
        Angebot vom {dateStr}, abgelaufen
      </span>
    )
  }

  return (
    <span className="flex items-center gap-1 text-xs text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full whitespace-nowrap">
      <Calendar className="h-3 w-3" />
      Angebot vom {dateStr}, {daysLeft} {daysLeft === 1 ? 'Tag' : 'Tage'} gültig
    </span>
  )
}

// Hintergrundfarbe via inline style (überschreibt zuverlässig bg-card)
function getRowStyle(isFirmlyBooked: boolean, lastAngebotDate: string | null): React.CSSProperties {
  if (isFirmlyBooked) return { backgroundColor: 'rgb(240 253 244)' }  // green-50
  if (!lastAngebotDate) return { backgroundColor: 'rgb(254 242 242)' } // red-50
  const daysAgo = Math.floor((Date.now() - new Date(lastAngebotDate).getTime()) / 86400000)
  if (daysAgo >= 14) return { backgroundColor: 'rgb(254 242 242)' }   // red-50
  return { backgroundColor: 'rgb(254 252 232)' }                       // yellow-50
}

export default function UsageList() {
  const navigate = useNavigate()
  const [search, setSearch] = useState(() => sessionStorage.getItem('usageList_search') ?? '')
  const [filter, setFilter] = useState<'all' | 'current' | 'future'>(() => (sessionStorage.getItem('usageList_filter') as 'all' | 'current' | 'future') ?? 'all')
  const [hideUnlimited, setHideUnlimited] = useState(() => sessionStorage.getItem('usageList_hideUnlimited') === 'true')
  const [colorFilter, setColorFilter] = useState<{ green: boolean; yellow: boolean; red: boolean }>(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem('usageList_colorFilter') ?? '{}')
      return { green: !!stored.green, yellow: !!stored.yellow, red: !!stored.red }
    } catch { return { green: false, yellow: false, red: false } }
  })

  useEffect(() => { sessionStorage.setItem('usageList_search', search) }, [search])
  useEffect(() => { sessionStorage.setItem('usageList_filter', filter) }, [filter])
  useEffect(() => { sessionStorage.setItem('usageList_hideUnlimited', String(hideUnlimited)) }, [hideUnlimited])
  useEffect(() => { sessionStorage.setItem('usageList_colorFilter', JSON.stringify(colorFilter)) }, [colorFilter])

  const isSaunameister = useIsSaunameister()
  const { data: myProfile } = useMyProfile()
  const { data: myContact } = useMyContact()
  const [onlyMine, setOnlyMine] = usePersistedState('usages.onlyMine', false)
  // Filter nach Verantwortlichem (nur für Nutzer mit eigenem Kontakt; nicht für Saunameister)
  const mineActive = onlyMine && !!myContact?.id && !isSaunameister

  const { data: allUnits } = usePropertyUnits()
  const saunaUnitId = allUnits?.find(u => u.name === SAUNA_UNIT_NAME)?.id

  const { data: usages, isLoading } = usePropertyUsages()
  const { data: groupUsagesData = [] } = useGroupUsages()
  const deleteUsage = useDeletePropertyUsage()
  const deleteGroup = useDeleteGroupUsage()

  const { data: angebotData } = useLastAngebotDates()
  const usageAngebotMap = angebotData?.usageAngebotMap ?? {}
  const groupAngebotMap = angebotData?.groupAngebotMap ?? {}

  const getUsageState = (usage: { date_from: string | null; date_to: string | null }): 'current' | 'future' | 'past' => {
    const now = new Date()
    const from = usage.date_from ? new Date(usage.date_from) : null
    const to = usage.date_to ? new Date(usage.date_to) : null
    if (from && from > now) return 'future'
    if (to && to < now) return 'past'
    return 'current'
  }

  const getColor = (isFirmlyBooked: boolean, lastAngebotDate: string | null): 'green' | 'yellow' | 'red' => {
    if (isFirmlyBooked) return 'green'
    if (!lastAngebotDate) return 'red'
    const daysAgo = Math.floor((Date.now() - new Date(lastAngebotDate).getTime()) / 86400000)
    return daysAgo >= 14 ? 'red' : 'yellow'
  }

  const groupById = new Map(groupUsagesData.map(g => [g.id, g]))

  const filtered = usages?.filter(u => {
    const contactName = u.contact
      ? u.contact.is_company
        ? u.contact.company_name
        : [u.contact.first_name, u.contact.last_name].filter(Boolean).join(' ')
      : ''
    const matchesSearch = (
      contactName?.toLowerCase().includes(search.toLowerCase()) ||
      u.unit?.name?.toLowerCase().includes(search.toLowerCase()) ||
      u.unit?.short_code?.toLowerCase().includes(search.toLowerCase()) ||
      u.calendar_comment?.toLowerCase().includes(search.toLowerCase())
    )
    if (!matchesSearch) return false
    if (mineActive && (u as any).responsible_contact_id !== myContact!.id) return false
    if (hideUnlimited && u.is_unlimited) return false
    // Datumsfilter: nicht als früher return – alle weiteren Filter müssen trotzdem greifen
    if (filter === 'current' && getUsageState(u) !== 'current') return false
    if (filter === 'future' && getUsageState(u) !== 'future') return false
    const anyColorActive = colorFilter.green || colorFilter.yellow || colorFilter.red
    if (anyColorActive) {
      // Bei Gastro-Event-Nutzungen die Farbe des Events verwenden
      const groupId = (u as any).group_usage?.id
      const lastAngebot = groupId
        ? (groupAngebotMap[groupId] ?? null)
        : (usageAngebotMap[u.id] ?? null)
      const isFirmlyBooked = groupId
        ? (groupById.get(groupId) as any)?.is_firmly_booked ?? u.is_firmly_booked
        : u.is_firmly_booked
      const c = getColor(isFirmlyBooked, lastAngebot)
      if (!colorFilter[c]) return false
    }
    return true
  }) ?? []

  // Raumeinheiten (z. B. Sauna: keine Betten, nur Nutzerplätze): deren „Nutzer“ werden nicht als Personen angezeigt oder addiert
  const roomUnitIds = new Set(
    (allUnits ?? []).filter(u => (u.max_persons ?? 0) <= 0 && (u.max_users ?? 0) > 0).map(u => u.id)
  )
  const isRoomUsage = (u: any) => !!u?.unit_id && roomUnitIds.has(u.unit_id)
  const adultsOf = (u: any) => (isRoomUsage(u) ? 0 : (u?.adults_count ?? 0))
  const childrenOf = (u: any) => (isRoomUsage(u) ? 0 : (u?.children_count ?? 0))

  const handleDelete = async (id: string) => {
    if (confirm('Nutzung wirklich deaktivieren?')) {
      await deleteUsage.mutateAsync(id)
    }
  }

  const handleDeleteGroup = async (id: string, name: string) => {
    if (confirm(`Gastro-Event „${name}" und alle zugehörigen Einheitenbuchungen löschen?`)) {
      await deleteGroup.mutateAsync(id)
    }
  }

  type RegularRow = { kind: 'regular'; usage: typeof filtered[0] }
  type GroupRow = {
    kind: 'group'
    groupId: string
    groupName: string
    groupNotes: string | null
    contact: typeof filtered[0]['contact']
    date_from: string | null
    date_to: string | null
    usages: typeof filtered
    totals: { adults: number; children: number; extraBeds: number }
    firstUsage: typeof filtered[0]
  }
  type DisplayRow = RegularRow | GroupRow

  // Gastro-Events direkt aus groupUsagesData aufbauen (nicht nur über Sub-Nutzungen),
  // damit auch Events ohne Einzel-Nutzungen oder mit unterschiedlichen Zuständen erscheinen.
  // Gleiche Filter wie für Einzel-Nutzungen anwenden.
  const filteredGroupUsages = groupUsagesData.filter(g => {
    const matchesSearch = !search || (
      (g.name?.toLowerCase().includes(search.toLowerCase())) ||
      ((g.contact as any)?.company_name?.toLowerCase().includes(search.toLowerCase())) ||
      ([(g.contact as any)?.first_name, (g.contact as any)?.last_name].filter(Boolean).join(' ').toLowerCase().includes(search.toLowerCase()))
    )
    if (!matchesSearch) return false
    if (mineActive && (g as any).responsible_contact_id !== myContact!.id) return false
    // Datumsfilter: nicht als früher return – alle weiteren Filter müssen trotzdem greifen
    if (filter === 'current' && getUsageState(g) !== 'current') return false
    if (filter === 'future' && getUsageState(g) !== 'future') return false
    const anyColorActive = colorFilter.green || colorFilter.yellow || colorFilter.red
    if (anyColorActive) {
      const c = getColor((g as any).is_firmly_booked ?? false, groupAngebotMap[g.id] ?? null)
      if (!colorFilter[c]) return false
    }
    return true
  })

  const displayRows: DisplayRow[] = []
  const seenGroups = new Set<string>()

  if (isSaunameister) {
    // Saunameister: nur Sauna-Nutzungen als Einzelzeilen (auch wenn Teil eines GastroEvents)
    const allUsages = usages ?? []
    // Debug: zeige geladene Einheiten-Namen in Konsole
    for (const usage of allUsages) {
      // Vergleich per ID (zuverlässiger als Name-Vergleich) mit Name als Fallback
      const isSaunaUnit = saunaUnitId
        ? (usage as any).unit_id === saunaUnitId
        : usage.unit?.name === SAUNA_UNIT_NAME
      if (!isSaunaUnit) continue
      const matchesSearch = !search || (
        (usage.unit?.name?.toLowerCase().includes(search.toLowerCase())) ||
        (usage.calendar_comment?.toLowerCase().includes(search.toLowerCase()))
      )
      if (!matchesSearch) continue
      if (filter === 'current' && getUsageState(usage) !== 'current') continue
      if (filter === 'future' && getUsageState(usage) !== 'future') continue
      displayRows.push({ kind: 'regular', usage })
    }
  } else {
    // Alle gefilterten Gastro-Events hinzufügen
    for (const group of filteredGroupUsages) {
      seenGroups.add(group.id)
      const allUsages = (group as any).usages ?? []
      const totals = allUsages.reduce(
        (acc: any, u: any) => ({
          adults: acc.adults + adultsOf(u),
          children: acc.children + childrenOf(u),
          extraBeds: acc.extraBeds + (u.extra_beds_count ?? 0),
        }),
        { adults: 0, children: 0, extraBeds: 0 }
      )
      displayRows.push({
        kind: 'group',
        groupId: group.id,
        groupName: group.name,
        groupNotes: (group as any).notes ?? null,
        contact: (group as any).contact ?? null,
        date_from: group.date_from,
        date_to: group.date_to,
        usages: allUsages,
        totals,
        firstUsage: allUsages[0] ?? null,
      } as any)
    }

    // Dann alle gefilterten Einzel-Nutzungen. Ausgeblendet werden nur Nutzungen, die zu einem
    // AKTIVEN Gastro-Event gehören (wie im Kalender). Nutzungen, deren Event gelöscht/deaktiviert
    // ist (oder nicht geladen werden konnte), bleiben sichtbar statt zu verschwinden.
    for (const usage of filtered) {
      const gu = (usage as any).group_usage
      if (!gu || !groupById.has(gu.id)) {
        displayRows.push({ kind: 'regular', usage })
      }
    }
  }

  // Sortieren: nach date_from aufsteigend (älteste/früheste Nutzung zuerst)
  displayRows.sort((a, b) => {
    const da = a.kind === 'group' ? a.date_from : a.usage.date_from
    const db = b.kind === 'group' ? b.date_from : b.usage.date_from
    if (!da && !db) return 0
    if (!da) return 1
    if (!db) return -1
    return da.localeCompare(db)
  })

  const formatDate = (date: string | null) =>
    date ? new Date(date).toLocaleDateString('de-DE') : '–'

  const formatCurrency = (val: number | null) =>
    val != null ? `${val.toLocaleString('de')} €` : '–'

  const getContactName = (usage: typeof filtered[0]) => {
    if (!usage.contact) return 'Unbekannt'
    if (usage.contact.is_company) return usage.contact.company_name ?? '–'
    return [usage.contact.first_name, usage.contact.last_name].filter(Boolean).join(' ') || '–'
  }

  const getStatusBadge = (usage: typeof filtered[0]) => {
    const now = new Date()
    const from = usage.date_from ? new Date(usage.date_from) : null
    const to = usage.date_to ? new Date(usage.date_to) : null
    if (usage.is_unlimited || !to) {
      return <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">Unbefristet</span>
    }
    if (from && from > now) {
      return <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Zukünftig</span>
    }
    if (to < now) {
      return <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">Beendet</span>
    }
    return <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">Aktiv</span>
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Nutzungen</h1>
          <p className="text-gray-500 mt-1">{displayRows.length} Einträge</p>
        </div>
        <div className="flex items-center gap-2">
          {!isSaunameister && (
            <Button
              variant="outline"
              onClick={() => navigate('/properties/group-usages/new')}
              className="gap-2 border-indigo-300 text-indigo-700 hover:bg-indigo-50"
            >
              <UsersRound className="h-4 w-4" />
              Neues Gastro-Event
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => navigate('/properties/usages/new')}
            className="gap-2 border-indigo-300 text-indigo-700 hover:bg-indigo-50"
          >
            <User className="h-4 w-4" />
            Neue Nutzung
          </Button>
        </div>
      </div>

      {/* Suche + Filter */}
      <div className="flex items-center gap-2 mb-6">
        {/* Suchfeld */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            placeholder="Nutzer, Einheit oder Notizen suchen..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-10 h-9"
          />
        </div>

        {/* Statusfilter */}
        <button
          onClick={() => setFilter(f => f === 'current' ? 'all' : 'current')}
          className={`h-9 px-3 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
            filter === 'current'
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'border-gray-300 text-gray-600 hover:border-gray-400 bg-white'
          }`}
        >
          Derzeit genutzt
        </button>
        <button
          onClick={() => setFilter(f => f === 'future' ? 'all' : 'future')}
          className={`h-9 px-3 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
            filter === 'future'
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'border-gray-300 text-gray-600 hover:border-gray-400 bg-white'
          }`}
        >
          Zukünftig genutzt
        </button>
        <button
          onClick={() => setHideUnlimited(v => !v)}
          className={`h-9 px-3 rounded-md border text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            hideUnlimited
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'border-gray-300 text-gray-600 hover:border-gray-400 bg-white'
          }`}
        >
          <Infinity className="h-3.5 w-3.5" />
          {hideUnlimited ? 'nicht anzeigen' : 'anzeigen'}
        </button>

        {/* Nur Nutzungen, für die ich verantwortlich bin */}
        {!isSaunameister && myContact?.id && (
          <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 whitespace-nowrap">
            <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={e => setOnlyMine(e.target.checked)} />
            Nur meine Nutzungen
          </label>
        )}

        {/* Farbfilter – kumulativ */}
        <div className="flex items-center gap-1 ml-1">
          {(['green', 'yellow', 'red'] as const).map(c => (
            <button
              key={c}
              onClick={() => setColorFilter(prev => ({ ...prev, [c]: !prev[c] }))}
              title={c === 'green' ? 'Fest gebucht' : c === 'yellow' ? 'Angebot vorhanden' : 'Kein/altes Angebot'}
              className={`h-9 px-3 rounded-md border flex items-center gap-1.5 text-xs font-medium transition-colors ${
                colorFilter[c]
                  ? c === 'green' ? 'bg-green-200 border-green-400 text-green-800'
                    : c === 'yellow' ? 'bg-yellow-200 border-yellow-400 text-yellow-800'
                    : 'bg-red-200 border-red-400 text-red-800'
                  : 'bg-white border-gray-300 text-gray-600 hover:border-gray-400'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                c === 'green' ? 'bg-green-500' : c === 'yellow' ? 'bg-yellow-500' : 'bg-red-500'
              }`} />
              {c === 'green' ? 'Grün' : c === 'yellow' ? 'Gelb' : 'Rot'}
            </button>
          ))}
        </div>

      </div>

      {/* Laden */}
      {isLoading && (
        <div className="grid gap-3">
          {[1,2,3,4,5].map(i => (
            <div key={i} className="h-24 bg-gray-100 rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {/* Liste */}
      {!isLoading && (
        <div className="grid gap-3">
          {displayRows.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center text-gray-400">
                <CalendarDays className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>Keine Nutzungen gefunden</p>
              </CardContent>
            </Card>
          )}

          {displayRows.map(row => {
            if (row.kind === 'group') {
              const { groupId, groupName, groupNotes, contact, date_from, usages: groupUsages, totals, firstUsage } = row
              const contactName = !contact ? 'Unbekannt'
                : contact.is_company ? (contact.company_name ?? '–')
                : [contact.first_name, contact.last_name].filter(Boolean).join(' ') || '–'
              const fullGroup = groupById.get(groupId)
              const groupFirmlyBooked = fullGroup?.is_firmly_booked ?? false
              const groupLastAngebot = groupAngebotMap[groupId] ?? null

              const responsibleContact = (fullGroup as any)?.responsible_contact
              const responsibleName = responsibleContact
                ? [responsibleContact.first_name, responsibleContact.last_name].filter(Boolean).join(' ')
                : null

              return (
                <Card
                  key={`group-${groupId}`}
                  className="hover:shadow-md transition-shadow"
                  style={getRowStyle(groupFirmlyBooked, groupLastAngebot)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 bg-indigo-600">
                        <UsersRound className="h-6 w-6 text-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        {/* Erste Zeile: Name, Badges, Angebot-Info */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-gray-900">{groupName}</span>
                          <span className="text-xs text-gray-500">{contactName}</span>
                          {groupUsages.map(u => u.unit && (
                            <a
                              key={u.id}
                              href={`/properties/units/${u.unit.id}/edit`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-mono hover:bg-blue-100 cursor-pointer"
                            >
                              {u.unit.name ?? u.unit.short_code}
                            </a>
                          ))}
                          {getStatusBadge({ date_from, date_to: row.date_to } as any)}
                          <AngebotBadge lastAngebotDate={groupLastAngebot} isFirmlyBooked={groupFirmlyBooked} />
                        </div>
                        {/* Zweite Zeile: Datum, Personen, Verantwortlicher, Notizen */}
                        <div className="flex items-center gap-4 mt-1 text-xs text-gray-400 min-w-0">
                          <span className="flex items-center gap-1 shrink-0">
                            <CalendarDays className="h-3 w-3" />
                            {formatDate(date_from)} – {formatDate(row.date_to)}
                          </span>
                          {(totals.adults > 0 || totals.children > 0 || totals.extraBeds > 0) && (
                            <span className="flex items-center gap-1 shrink-0">
                              <Users className="h-3 w-3" />
                              {totals.adults > 0 && `${totals.adults} Erw.`}
                              {totals.children > 0 && ` ${totals.children} Kinder`}
                              {totals.extraBeds > 0 && (
                                <span className="flex items-center gap-0.5">
                                  <Bed className="h-3 w-3" />{totals.extraBeds}
                                </span>
                              )}
                            </span>
                          )}
                          {responsibleName && (
                            <span className="flex items-center gap-1 shrink-0 text-indigo-500">
                              <UserCog className="h-3 w-3" />
                              <span>verantwortlich:</span>
                              {responsibleName}
                            </span>
                          )}
                          {groupNotes && (
                            <span className="truncate text-gray-400 italic" title={groupNotes}>
                              · {groupNotes}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => navigate(`/properties/group-usages/${groupId}/edit`)}
                          title="Gastro-Event bearbeiten"
                          className="text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteGroup(groupId, groupName)}
                          title="Gastro-Event löschen"
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            }

            // Regular usage row
            const { usage } = row
            const usageFirmlyBooked = usage.is_firmly_booked ?? false
            const usageLastAngebot = usageAngebotMap[usage.id] ?? null
            const usageResponsible = (usage as any).responsible_contact
            const usageResponsibleName = usageResponsible
              ? [usageResponsible.first_name, usageResponsible.last_name].filter(Boolean).join(' ')
              : null
            const canEditUsage = !isSaunameister || (usage as any).created_by_user_id === myProfile?.id

            return (
              <Card
                key={usage.id}
                className="hover:shadow-md transition-shadow"
                style={getRowStyle(usageFirmlyBooked, usageLastAngebot)}
              >
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 bg-indigo-100">
                      <Users className="h-6 w-6 text-indigo-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      {/* Erste Zeile: Name, Badges, Angebot-Info */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-900">{getContactName(usage)}</span>
                        {usage.unit && (
                          <a
                            href={`/properties/units/${usage.unit.id}/edit`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-mono hover:bg-blue-100 cursor-pointer"
                          >
                            {usage.unit.name ?? usage.unit.short_code}
                          </a>
                        )}
                        {getStatusBadge(usage)}
                        <AngebotBadge lastAngebotDate={usageLastAngebot} isFirmlyBooked={usageFirmlyBooked} />
                      </div>
                      {/* Zweite Zeile: Datum, Personen, Miete, Notizen */}
                      <div className="flex items-center gap-4 mt-1 text-xs text-gray-400 min-w-0">
                        <span className="flex items-center gap-1 shrink-0">
                          <CalendarDays className="h-3 w-3" />
                          {formatDate(usage.date_from)} – {usage.is_unlimited ? '∞' : formatDate(usage.date_to)}
                        </span>
                        {(adultsOf(usage) > 0 || childrenOf(usage) > 0 || (!isRoomUsage(usage) && usage.extra_beds_count > 0)) && (
                          <span className="flex items-center gap-1 shrink-0">
                            <Users className="h-3 w-3" />
                            {adultsOf(usage) > 0 && `${adultsOf(usage)} Erw.`}
                            {childrenOf(usage) > 0 && ` ${childrenOf(usage)} Kinder`}
                            {!isRoomUsage(usage) && usage.extra_beds_count > 0 && (
                              <span className="flex items-center gap-0.5">
                                <Bed className="h-3 w-3" />{usage.extra_beds_count}
                              </span>
                            )}
                          </span>
                        )}
                        {usage.rent_actual != null && (
                          <span className="font-medium text-green-600 shrink-0">
                            {formatCurrency(usage.rent_actual)} / {usage.rental_period ?? 'Periode'}
                          </span>
                        )}
                        {usageResponsibleName && (
                          <span className="flex items-center gap-1 shrink-0 text-indigo-500">
                            <UserCog className="h-3 w-3" />
                            <span>verantwortlich:</span>
                            {usageResponsibleName}
                          </span>
                        )}
                        {usage.calendar_comment && (
                          <span className="truncate text-gray-400 italic" title={usage.calendar_comment}>
                            · {usage.calendar_comment}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {canEditUsage ? (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => navigate(`/properties/usages/${usage.id}/edit`)}
                            title="Nutzung bearbeiten"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(usage.id)}
                            title="Löschen"
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => navigate(`/properties/usages/${usage.id}/edit`)}
                          title="Nutzung ansehen (nur lesen)"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
