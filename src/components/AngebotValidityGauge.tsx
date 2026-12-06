import { Label } from '@/components/ui/label'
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
  const isExpired = daysAgo !== null && daysAgo >= VALIDITY_DAYS
  const noAngebot = daysAgo === null

  // Prozentsatz: 0 = frisch, 100 = genau abgelaufen / darüber
  const pct = daysAgo !== null ? Math.min(100, Math.round((daysAgo / VALIDITY_DAYS) * 100)) : 100
  const daysLeft = isValid ? VALIDITY_DAYS - daysAgo! : 0

  // Fortschrittsbalken-Farbe
  const barColorClass = isFirmlyBooked
    ? 'bg-green-500'
    : isValid
      ? pct < 50
        ? 'bg-green-400'
        : 'bg-amber-400'
      : 'bg-red-400'

  // Hintergrundfarbe des Widgets
  const bgClass = isFirmlyBooked
    ? 'bg-green-50 border-green-200'
    : isValid
      ? 'bg-yellow-50 border-yellow-200'
      : 'bg-red-50 border-red-200'

  return (
    <div className={`rounded-lg border p-3 space-y-3 transition-colors ${bgClass}`}>
      {/* Angebot-Validität */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
            <Calendar className="h-3.5 w-3.5 text-gray-400" />
            Letztes Angebot
          </div>
          <div className="flex items-center gap-1 text-xs">
            {noAngebot && (
              <span className="flex items-center gap-1 text-red-600 font-medium">
                <AlertCircle className="h-3 w-3" />
                Kein Angebot
              </span>
            )}
            {isExpired && (
              <span className="flex items-center gap-1 text-red-600 font-medium">
                <AlertCircle className="h-3 w-3" />
                Abgelaufen
              </span>
            )}
            {isValid && (
              <span className="flex items-center gap-1 text-green-700 font-medium">
                <Clock className="h-3 w-3" />
                Noch {daysLeft} {daysLeft === 1 ? 'Tag' : 'Tage'} gültig
              </span>
            )}
          </div>
        </div>

        {lastAngebotDate && (
          <p className="text-xs text-gray-500 mb-2">
            {new Date(lastAngebotDate).toLocaleDateString('de-DE')}
            {' · '}
            {daysAgo} von {VALIDITY_DAYS} Tagen verstrichen
          </p>
        )}

        {/* Fortschrittsbalken */}
        <div className="h-2 bg-white/60 rounded-full overflow-hidden border border-gray-200">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
            style={{ width: `${noAngebot ? 100 : pct}%` }}
          />
        </div>
        <div className="flex justify-between mt-0.5 px-0.5">
          <span className="text-[10px] text-gray-400">0</span>
          <span className="text-[10px] text-gray-400">7</span>
          <span className="text-[10px] text-gray-400">14 Tage</span>
        </div>
      </div>

      {/* Fest-gebucht-Schalter */}
      <div className="flex items-center justify-between pt-2 border-t border-black/5">
        <div className="flex items-center gap-2">
          {isFirmlyBooked && (
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          )}
          <Label
            htmlFor="firmly-booked-switch"
            className="font-medium cursor-pointer select-none"
          >
            fest gebucht
          </Label>
        </div>
        <Switch
          id="firmly-booked-switch"
          checked={isFirmlyBooked}
          onCheckedChange={onToggleFirmlyBooked}
          disabled={disabled}
        />
      </div>
    </div>
  )
}
