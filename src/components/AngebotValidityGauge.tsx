import { Switch } from '@/components/ui/switch'
import { Calendar, CheckCircle2, AlertCircle, Clock } from 'lucide-react'

interface AngebotValidityGaugeProps {
  lastAngebotDate: string | null
  isFirmlyBooked: boolean
  onToggleFirmlyBooked: (val: boolean) => void
  disabled?: boolean
}

export default function AngebotValidityGauge({
  lastAngebotDate,
  isFirmlyBooked,
  onToggleFirmlyBooked,
  disabled,
}: AngebotValidityGaugeProps) {
  const VALIDITY_DAYS = 14

  const daysAgo = lastAngebotDate
    ? Math.floor((Date.now() - new Date(lastAngebotDate).getTime()) / 86400000)
    : null

  const isValid = daysAgo !== null && daysAgo < VALIDITY_DAYS
  const noAngebot = daysAgo === null

  const pct = daysAgo !== null ? Math.min(100, Math.round((daysAgo / VALIDITY_DAYS) * 100)) : 100
  const daysLeft = isValid ? VALIDITY_DAYS - daysAgo! : 0

  const barColorClass = isFirmlyBooked
    ? 'bg-green-500'
    : isValid
      ? pct < 50 ? 'bg-green-400' : 'bg-amber-400'
      : 'bg-red-400'

  const bgClass = isFirmlyBooked
    ? 'bg-green-50'
    : isValid
      ? 'bg-yellow-50'
      : 'bg-red-50'

  // Statustext rechts vom Balken
  const statusEl = isFirmlyBooked ? null : noAngebot
    ? <span className="flex items-center gap-0.5 text-red-600 whitespace-nowrap"><AlertCircle className="h-3 w-3" /> Kein Angebot</span>
    : !isValid
      ? <span className="flex items-center gap-0.5 text-red-600 whitespace-nowrap"><AlertCircle className="h-3 w-3" /> Abgelaufen</span>
      : <span className="flex items-center gap-0.5 text-green-700 whitespace-nowrap"><Clock className="h-3 w-3" /> {daysLeft} T. gültig</span>

  return (
    <div className={`rounded-lg border border-gray-200 px-3 py-2 transition-colors ${bgClass}`}>
      <div className="flex items-center gap-3">

        {/* Kalender + Datum */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Calendar className="h-3.5 w-3.5 text-gray-400" />
          <span className="text-xs text-gray-600 whitespace-nowrap">
            {lastAngebotDate
              ? new Date(lastAngebotDate).toLocaleDateString('de-DE')
              : <span className="text-gray-400 italic">kein Angebot</span>
            }
          </span>
        </div>

        {/* Fortschrittsbalken */}
        <div className="flex-1 h-1.5 bg-white/70 rounded-full overflow-hidden border border-gray-200 min-w-0">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
            style={{ width: `${noAngebot ? 100 : pct}%` }}
          />
        </div>

        {/* Status */}
        <span className="text-xs font-medium shrink-0">{statusEl}</span>

        {/* Trennstrich */}
        <div className="h-4 w-px bg-gray-300 shrink-0" />

        {/* fest gebucht */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isFirmlyBooked && <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />}
          <span className="text-xs font-medium text-gray-700 whitespace-nowrap">fest gebucht</span>
          <Switch
            checked={isFirmlyBooked}
            onCheckedChange={onToggleFirmlyBooked}
            disabled={disabled}
            className="scale-90"
          />
        </div>
      </div>
    </div>
  )
}
