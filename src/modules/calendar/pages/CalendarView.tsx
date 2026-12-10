import { useRef, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import { usePropertyUsages, useGroupUsages, useSavePropertyUsage } from '@/modules/properties/hooks/useProperties'
import { useCanWrite, useIsSaunameister, useMyProfile } from '@/hooks/usePermissions'
import { SAUNA_UNIT_NAME } from '@/lib/constants'
import { Card, CardContent } from '@/components/ui/card'

import { useNavigate, useLocation } from 'react-router-dom'

// Ermittelt anhand der Helligkeit (Luminanz) einer Hex-Farbe, ob schwarzer
// oder weißer Text besser lesbar ist
function getTextColor(hex: string): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return '#ffffff'
  const r = parseInt(clean.substring(0, 2), 16)
  const g = parseInt(clean.substring(2, 4), 16)
  const b = parseInt(clean.substring(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#1f2937' : '#ffffff'
}

function addOneDay(dateStr: string): string {
  const d = new Date(dateStr)
  d.setDate(d.getDate() + 1)
  return d.toISOString().split('T')[0]
}

export default function CalendarView() {
  const navigate = useNavigate()
  // Alle Nutzer mit Schreibrecht (Admin, Manager, Saunameister) dürfen Termine verschieben;
  // Klick auf einen Termin öffnet für alle Nutzer das Formular.
  const canWrite = useCanWrite()
  const isSaunameister = useIsSaunameister()
  const { data: myProfile } = useMyProfile()
  const { data: usages, isLoading: usagesLoading } = usePropertyUsages()
  const { data: groupUsages, isLoading: groupLoading } = useGroupUsages()
  const saveUsage = useSavePropertyUsage()
  const calendarRef = useRef<FullCalendar>(null)
  const [view, setView] = useState('dayGridMonth')
  const location = useLocation()
  const initialDate = location.state?.calendarDate ?? undefined

  const isLoading = usagesLoading || groupLoading

  // IDs der Einzel-Nutzungen, die zu einem aktiven Gastroevent gehören → werden ausgeblendet
  // Ausnahme: Saunameister sieht Sauna-Nutzungen auch wenn sie Teil eines GastroEvents sind
  const groupUsageChildIds = new Set<string>(
    (groupUsages ?? []).flatMap(g => (g.usages ?? []).map(u => u.id))
  )

  // ── Einzel-Nutzungen ────────────────────────────────────────────────────────
  // Saunameister: nur Sauna-Einheit, auch GastroEvent-Kinder anzeigen
  // Normale User: GastroEvent-Kinder ausblenden (werden als GastroEvent-Block gezeigt)
  const individualEvents = (usages ?? [])
    .filter(u => {
      if (!u.show_in_calendar || !u.date_from) return false
      if (isSaunameister) return u.unit?.name === SAUNA_UNIT_NAME
      return !groupUsageChildIds.has(u.id)
    })
    .map(u => {
      const contactName = u.contact
        ? u.contact.is_company
          ? u.contact.company_name ?? ''
          : [u.contact.first_name, u.contact.last_name].filter(Boolean).join(' ')
        : ''

      const unitName = u.unit?.name ?? u.unit?.short_code ?? ''
      const color = (u.unit as any)?.color ?? '#3b82f6'
      const textColor = getTextColor(color)

      return {
        id: `usage-${u.id}`,
        title: [unitName, contactName].filter(Boolean).join(' · '),
        start: u.date_from!,
        end: u.date_to ? addOneDay(u.date_to) : undefined,
        allDay: true,
        backgroundColor: color,
        borderColor: color,
        textColor,
        // Saunameister darf nur eigene Nutzungen verschieben
        editable: canWrite && (!isSaunameister || (u as any).created_by_user_id === myProfile?.id),
        extendedProps: {
          isGroup: false,
          unitName,
          contactName,
          notes: u.notes,
          calendar_comment: u.calendar_comment,
          rent_actual: u.rent_actual,
          usageId: u.id,
          textColor,
        }
      }
    })

  // ── Gastroevent-Events (ein Event pro Gruppe) ────────────────────────────────
  const groupEvents = (groupUsages ?? [])
    .filter(g => {
      // Nur anzeigen wenn mindestens eine Einzel-Nutzung show_in_calendar hat
      // UND das Gruppe hat ein Datum
      const hasCalendarUsage = (g.usages ?? []).some(u => u.show_in_calendar)
      return hasCalendarUsage && g.date_from
    })
    .map(g => {
      const contactName = g.contact
        ? g.contact.is_company
          ? g.contact.company_name ?? ''
          : [g.contact.first_name, g.contact.last_name].filter(Boolean).join(' ')
        : ''

      // Farbe: erste Einheit mit Farbe nehmen, sonst dunkelblau
      const firstColor = (g.usages ?? [])
        .map(u => (u.unit as any)?.color)
        .find((c): c is string => !!c) ?? '#1e40af'
      const textColor = getTextColor(firstColor)

      const title = [g.name ?? 'Gastroevent', contactName].filter(Boolean).join(' · ')

      return {
        id: `group-${g.id}`,
        title,
        start: g.date_from!,
        end: g.date_to ? addOneDay(g.date_to) : undefined,
        allDay: true,
        backgroundColor: firstColor,
        borderColor: firstColor,
        textColor,
        // Gastroevents nicht per Drag & Drop verschiebbar
        editable: false,
        extendedProps: {
          isGroup: true,
          groupId: g.id,
          contactName,
          groupName: g.name,
          textColor,
        }
      }
    })

  // Saunameister sieht keine GastroEvent-Blöcke, nur die einzelne Sauna-Nutzung
  const events = isSaunameister ? individualEvents : [...individualEvents, ...groupEvents]

  // ── Drag & Drop (nur für Einzel-Nutzungen) ──────────────────────────────────
  const handleEventDrop = async (info: any) => {
    if (!canWrite || info.event.extendedProps.isGroup) return

    const { event } = info
    const newStart = event.startStr
    const newEnd = event.endStr
      ? new Date(new Date(event.endStr).setDate(new Date(event.endStr).getDate() - 1))
          .toISOString().split('T')[0]
      : null

    try {
      const usageId = event.extendedProps.usageId
      await saveUsage.mutateAsync({ id: usageId, date_from: newStart, date_to: newEnd })
    } catch {
      info.revert()
    }
  }

  const handleEventResize = async (info: any) => {
    if (!canWrite || info.event.extendedProps.isGroup) return

    const { event } = info
    const newStart = event.startStr
    const newEnd = event.endStr
      ? new Date(new Date(event.endStr).setDate(new Date(event.endStr).getDate() - 1))
          .toISOString().split('T')[0]
      : null

    try {
      const usageId = event.extendedProps.usageId
      await saveUsage.mutateAsync({ id: usageId, date_from: newStart, date_to: newEnd })
    } catch {
      info.revert()
    }
  }

  // ── Klick: Gastroevent → Gruppenformular, Einzel → Nutzungsformular ─────────
  const handleEventClick = (info: any) => {
    const { isGroup, groupId, usageId } = info.event.extendedProps
    const currentDate = calendarRef.current?.getApi().getDate().toISOString()

    if (isGroup) {
      navigate(`/properties/group-usages/${groupId}/edit`, {
        state: { from: 'calendar', calendarDate: currentDate }
      })
    } else {
      navigate(`/properties/usages/${usageId}/edit`, {
        state: { from: 'calendar', calendarDate: currentDate }
      })
    }
  }

  // ── Event-Inhalt ─────────────────────────────────────────────────────────────
  const renderEventContent = (eventInfo: any) => {
    const { isGroup, groupName, unitName, contactName, calendar_comment, textColor } = eventInfo.event.extendedProps
    return (
      <div className="p-0.5 overflow-hidden" style={{ color: textColor }}>
        {isGroup ? (
          <>
            <div className="font-semibold text-xs truncate">
              🎉 {groupName ?? 'Gastroevent'}
            </div>
            {contactName && (
              <div className="text-xs opacity-90 truncate">{contactName}</div>
            )}
          </>
        ) : (
          <>
            <div className="font-semibold text-xs truncate">{unitName}</div>
            {contactName && (
              <div className="text-xs opacity-90 truncate">{contactName}</div>
            )}
            {calendar_comment && (
              <div className="text-xs opacity-75 truncate italic">{calendar_comment}</div>
            )}
          </>
        )}
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-96">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-500">Kalender wird geladen...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Kalender</h1>
          <p className="text-gray-500 mt-1">
            {events.length} Termine · {canWrite ? 'Bearbeitbar per Drag & Drop' : 'Nur Ansicht'}
          </p>
        </div>

        {/* Ansicht wechseln */}
        <div className="flex gap-2">
          {[
            { key: 'dayGridMonth', label: 'Monat' },
            { key: 'timeGridWeek', label: 'Woche' },
            { key: 'dayGridYear', label: 'Jahr' },
          ].map(v => (
            <button
              key={v.key}
              onClick={() => {
                setView(v.key)
                calendarRef.current?.getApi().changeView(v.key)
              }}
              className={`
                px-3 py-1.5 rounded-md text-sm font-medium transition-colors
                ${view === v.key
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border text-gray-600 hover:bg-gray-50'
                }
              `}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hinweis */}
      <div className="mb-4 p-3 bg-orange-50 border border-orange-200 rounded-md text-sm text-orange-700">
        {canWrite
          ? 'Einzeltermine können per Drag & Drop verschoben werden. Klick öffnet die Bearbeitung.'
          : 'Klick auf einen Termin öffnet die Details.'}
      </div>

      {/* Kalender */}
      <Card>
        <CardContent className="p-4">
          <FullCalendar
            ref={calendarRef}
            initialDate={initialDate}
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView="dayGridMonth"
            locale="de"
            firstDay={1}
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: '',
            }}
            buttonText={{
              today: 'Heute',
              month: 'Monat',
              week: 'Woche',
            }}
            events={events}
            eventContent={renderEventContent}
            editable={canWrite}
            droppable={canWrite}
            eventDrop={handleEventDrop}
            eventResize={handleEventResize}
            eventClick={handleEventClick}
            eventDisplay="block"
            dayMaxEvents={4}
            moreLinkText={n => `+${n} weitere`}
            height="auto"
            weekNumbers={true}
            weekText="KW"
            eventTimeFormat={{
              hour: undefined,
              minute: undefined,
              meridiem: false,
            }}
          />
        </CardContent>
      </Card>

      {/* Legende */}
      <div className="mt-4 flex flex-wrap gap-3">
        {Array.from(
          new Map(
            (usages ?? [])
              .filter(u => u.show_in_calendar && u.unit)
              .map(u => [
                u.unit!.id,
                {
                  name: u.unit!.name ?? u.unit!.short_code ?? '',
                  color: (u.unit as any)?.color ?? '#3b82f6',
                }
              ])
          ).values()
        ).map((item, i) => (
          <div key={i} className="flex items-center gap-1.5 text-xs text-gray-600">
            <div
              className="w-3 h-3 rounded-sm flex-shrink-0"
              style={{ backgroundColor: item.color }}
            />
            {item.name}
          </div>
        ))}
      </div>
    </div>
  )
}
